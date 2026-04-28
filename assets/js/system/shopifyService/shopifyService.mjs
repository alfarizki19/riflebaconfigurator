// ============================================================
// SHOPIFY SERVICE
// assets/js/system/shopifyService/shopifyService.mjs
//
// Tanggung jawab:
//   1. Fetch harga & ketersediaan dari Shopify Storefront API
//   2. Update window.part.* (price, available, stok)
//   3. Tandai elemen DOM dengan class .sold-out jika tidak tersedia
//   4. Intercept klik pada item .sold-out → tampilkan popup
// ============================================================

// ============================================================
// CONFIG
// ============================================================
const SHOPIFY_CONFIG = {
    storeDomain:     'alfarizkidemostore.myshopify.com',
    storefrontToken: '389e52715cdb96ff4be0b2a82a04d952',
    apiVersion:      '2024-01',
};


// ============================================================
// COLLECT ALL GIDs FROM window.part.*
// ============================================================
function collectAllGids() {
    const gids = new Set();

    if (!window.part) {
        console.warn('🛒 Shopify Service: window.part is not defined');
        return [];
    }

    Object.values(window.part).forEach(partObj => {
        Object.values(partObj).forEach(brandEntry => {
            if (!brandEntry.products) return;
            Object.values(brandEntry.products).forEach(product => {
                if (!product.variants) return;
                Object.values(product.variants).forEach(variant => {
                    if (variant.shopifyID) gids.add(variant.shopifyID);
                });
            });
        });
    });

    return [...gids];
}


// ============================================================
// FETCH FROM SHOPIFY STOREFRONT API (batch 100)
// ============================================================
async function fetchShopifyData(gids) {
    const { storeDomain, storefrontToken, apiVersion } = SHOPIFY_CONFIG;

    const query = `
        query GetVariants($ids: [ID!]!) {
            nodes(ids: $ids) {
                ... on ProductVariant {
                    id
                    price {
                        amount
                        currencyCode
                    }
                    availableForSale
                }
            }
        }
    `;

    const BATCH = 100;
    const results = {};

    for (let i = 0; i < gids.length; i += BATCH) {
        const batch = gids.slice(i, i + BATCH);

        const response = await fetch(
            `https://${storeDomain}/api/${apiVersion}/graphql.json`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Shopify-Storefront-Access-Token': storefrontToken,
                },
                body: JSON.stringify({ query, variables: { ids: batch } }),
            }
        );

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const json = await response.json();

        if (json.errors) {
            throw new Error(json.errors.map(e => e.message).join('; '));
        }

        json.data.nodes.forEach(node => {
            if (node && node.id) {
                results[node.id] = {
                    price:     parseFloat(node.price.amount),
                    currency:  node.price.currencyCode,
                    available: node.availableForSale,
                };
            }
        });
    }

    return results;
}


// ============================================================
// APPLY SHOPIFY DATA → window.part.*
// ============================================================
function applyShopifyDataToInventory(shopifyResults) {
    if (!window.part) return;

    let updated = 0;

    Object.values(window.part).forEach(partObj => {
        Object.values(partObj).forEach(brandEntry => {
            if (!brandEntry.products) return;
            Object.values(brandEntry.products).forEach(product => {
                if (!product.variants) return;
                Object.values(product.variants).forEach(variant => {
                    const data = shopifyResults[variant.shopifyID];
                    if (data) {
                        variant.price     = data.price;
                        variant.available = data.available;
                        variant.stok      = data.available ? 1 : 0;
                        updated++;
                    }
                });
            });
        });
    });

    console.log(`🛒 Shopify Service: Updated ${updated} variants in inventory`);
}


// ============================================================
// APPLY .sold-out CLASS TO DOM ELEMENTS
//
// Rule:
//   - Product punya beberapa variant  → tandai di variant card
//   - Product hanya 1 variant "no variant" → tandai di product card
// ============================================================
function applySoldOutStyles() {
    if (!window.part) return;

    let marked = 0;

    Object.entries(window.part).forEach(([partName, partObj]) => {
        Object.entries(partObj).forEach(([brandKey, brandEntry]) => {
            if (!brandEntry.products) return;

            Object.entries(brandEntry.products).forEach(([productKey, product]) => {
                if (!product.variants) return;

                const variantEntries = Object.entries(product.variants);
                const isNoVariantProduct =
                    variantEntries.length === 1 &&
                    variantEntries[0][1].variantTitle === 'no variant';

                variantEntries.forEach(([variantKey, variant]) => {
                    if (variant.available !== false) return;

                    if (isNoVariantProduct) {
                        // Tandai product card
                        // ID format: productCard_{partName}_{brandKey}{productKey}{variantKey}
                        const cardId = `productCard_${partName}_${brandKey}${productKey}${variantKey}`;
                        const el = document.getElementById(cardId);
                        if (el) {
                            el.classList.add('sold-out');
                            marked++;
                        }
                    } else {
                        // Tandai variant card
                        // ID format: variantCard_{variant.id}
                        const cardId = `variantCard_${variant.id}`;
                        const el = document.getElementById(cardId);
                        if (el) {
                            el.classList.add('sold-out');
                            marked++;
                        }
                    }

                    // Tandai summary items card (selalu di level variant)
                    // ID format: summaryItemsCard_{partName}_{brandKey}{productKey}{variantKey}
                    const summaryCardId = `summaryItemsCard_${partName}_${brandKey}${productKey}${variantKey}`;
                    const summaryEl = document.getElementById(summaryCardId);
                    if (summaryEl) {
                        summaryEl.classList.add('sold-out');
                        marked++;
                    }
                });
            });
        });
    });

    console.log(`🛒 Shopify Service: Marked ${marked} sold-out elements`);
}


// ============================================================
// SOLD OUT POPUP
// ============================================================
function showSoldOutPopup() {
    const popup = document.getElementById('sold-out-popup');
    if (popup) popup.classList.remove('hidden');
}

export function hideSoldOutPopup() {
    const popup = document.getElementById('sold-out-popup');
    if (popup) popup.classList.add('hidden');
}


// ============================================================
// CLICK INTERCEPTION — document capture phase
// Runs BEFORE element-level listeners (termasuk dataController)
// ============================================================
function setupSoldOutClickInterception() {
    document.addEventListener('click', function (e) {
        const soldOutEl = e.target.closest('.sold-out');
        if (!soldOutEl) return;

        e.stopImmediatePropagation();
        e.preventDefault();
        showSoldOutPopup();
    }, true);

    console.log('🛒 Shopify Service: Sold-out click interception active');
}


// ============================================================
// MAIN ENTRY POINT
// Dipanggil dari loadingSystem.mjs saat Stage 5
// ============================================================
export async function initShopifyService() {
    console.log('🛒 Shopify Service: Initializing...');

    try {
        const gids = collectAllGids();
        console.log(`🛒 Shopify Service: Collected ${gids.length} GIDs`);

        if (gids.length === 0) {
            console.warn('🛒 Shopify Service: No GIDs found — skipping fetch');
            return;
        }

        const shopifyResults = await fetchShopifyData(gids);
        console.log(`🛒 Shopify Service: Fetched ${Object.keys(shopifyResults).length} results`);

        applyShopifyDataToInventory(shopifyResults);
        applySoldOutStyles();
        setupSoldOutClickInterception();

        console.log('🛒 Shopify Service: Ready ✅');

    } catch (err) {
        console.error('🛒 Shopify Service: Fetch failed —', err.message);
        console.warn('🛒 Shopify Service: Continuing with hardcoded prices');
        // Non-fatal: app tetap berjalan dengan harga hardcoded di itemsInventory
        // Sold-out interception tetap aktif (tidak ada item sold-out = tidak ada masalah)
        setupSoldOutClickInterception();
    }
}
