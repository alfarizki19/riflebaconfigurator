// ============================================================
// CHECKOUT SERVICE
// assets/js/system/shopifyService/checkoutService.mjs
//
// Tanggung jawab:
//   1. Kumpulkan semua part yang dipilih (quantity > 0)
//   2. Validasi: cart kosong, ada item sold-out
//   3. Buat cart via Shopify Storefront API (cartCreate)
//   4. Tampilkan popups yang sesuai
//   5. Redirect ke Shopify checkout URL (same tab)
// ============================================================

const SHOPIFY_CONFIG = {
    storeDomain:     'alfarizkidemostore.myshopify.com',
    storefrontToken: '389e52715cdb96ff4be0b2a82a04d952',
    apiVersion:      '2024-01',
};


// ============================================================
// COLLECT SELECTED ITEMS (quantity === 1)
// ============================================================
function getSelectedItems() {
    const items = [];
    if (!window.part) return items;

    Object.values(window.part).forEach(partObj => {
        Object.values(partObj).forEach(brandEntry => {
            if (!brandEntry.products) return;
            Object.values(brandEntry.products).forEach(product => {
                if (!product.variants) return;
                Object.values(product.variants).forEach(variant => {
                    if (variant.quantity === 1 && variant.shopifyID) {
                        items.push({
                            gid:       variant.shopifyID,
                            quantity:  1,
                            available: variant.available,
                        });
                    }
                });
            });
        });
    });

    return items;
}


// ============================================================
// VALIDATION HELPERS
// ============================================================
function hasSoldOutSelected(items) {
    return items.some(item => item.available === false);
}


// ============================================================
// SHOPIFY STOREFRONT API — cartCreate
// ============================================================
async function createShopifyCart(items) {
    const { storeDomain, storefrontToken, apiVersion } = SHOPIFY_CONFIG;

    const mutation = `
        mutation CartCreate($input: CartInput!) {
            cartCreate(input: $input) {
                cart {
                    id
                    checkoutUrl
                }
                userErrors {
                    field
                    message
                }
            }
        }
    `;

    const lines = items.map(item => ({
        merchandiseId: item.gid,
        quantity:      item.quantity,
    }));

    const response = await fetch(
        `https://${storeDomain}/api/${apiVersion}/graphql.json`,
        {
            method:  'POST',
            headers: {
                'Content-Type':                        'application/json',
                'X-Shopify-Storefront-Access-Token':   storefrontToken,
            },
            body: JSON.stringify({
                query:     mutation,
                variables: { input: { lines } },
            }),
        }
    );

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const json = await response.json();

    if (json.errors) {
        throw new Error(json.errors.map(e => e.message).join('; '));
    }

    const { cart, userErrors } = json.data.cartCreate;

    if (userErrors && userErrors.length > 0) {
        throw new Error(userErrors.map(e => e.message).join('; '));
    }

    return cart;
}


// ============================================================
// POPUP HELPERS
// ============================================================
function showPopup(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
}

function hidePopup(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
}

export function hideCheckoutModePopup()    { hidePopup('checkout-mode-popup');    }
export function hideCheckoutLoadingPopup() { hidePopup('checkout-loading-popup'); }
export function hideCheckoutSuccessPopup() { hidePopup('checkout-success-popup'); }
export function hideCheckoutSoldoutPopup() { hidePopup('checkout-soldout-popup'); }
export function hideCheckoutEmptyPopup()   { hidePopup('checkout-empty-popup');   }
export function hideCheckoutErrorPopup()   { hidePopup('checkout-error-popup');   }


// ============================================================
// CORE CHECKOUT RUNNER
// Dipanggil setelah user memilih mode dari popup
//
// Flow:
//   1. Tutup mode popup
//   2. Tampilkan loading overlay
//   3. Validasi (kosong / sold-out) → jika gagal, hide loading + show warning
//   4. Buat cart via API
//   5. Dummy  → hide loading + show success popup (no redirect)
//      Real   → hide loading + show success popup + redirect ke Shopify
//   6. Error  → hide loading + show error popup
// ============================================================
async function runCheckout(mode) {
    console.log(`🛒 Checkout: Running in [${mode}] mode`);

    // 1. Tutup mode selection popup
    hidePopup('checkout-mode-popup');

    // 2. Tampilkan loading overlay — blokir interaksi user
    showPopup('checkout-loading-popup');

    // 3. Validasi
    const items = getSelectedItems();
    console.log(`🛒 Checkout: ${items.length} items selected`);

    if (items.length === 0) {
        console.warn('🛒 Checkout: Cart is empty');
        hidePopup('checkout-loading-popup');
        showPopup('checkout-empty-popup');
        return;
    }

    if (hasSoldOutSelected(items)) {
        console.warn('🛒 Checkout: Sold-out items in selection');
        hidePopup('checkout-loading-popup');
        showPopup('checkout-soldout-popup');
        return;
    }

    // 4. Buat cart via Shopify API
    try {
        console.log('🛒 Checkout: Creating cart...');
        const cart = await createShopifyCart(items);
        console.log('🛒 Checkout: Cart created —', cart.id);

        hidePopup('checkout-loading-popup');

        if (mode === 'dummy') {
            // Dummy: konfirmasi sukses, tidak redirect
            setSuccessPopupText(
                'Cart Created!',
                'Dummy checkout successful. Cart was created in Shopify.',
                'No redirect — this is a test only.'
            );
            showPopup('checkout-success-popup');

        } else {
            // Real: konfirmasi sukses, lalu redirect ke Shopify checkout
            setSuccessPopupText(
                'Order Submitted!',
                'Your build has been added to cart successfully.',
                'Redirecting to checkout page...'
            );
            showPopup('checkout-success-popup');

            setTimeout(() => {
                window.location.href = cart.checkoutUrl;
            }, 2500);
        }

    } catch (err) {
        console.error('🛒 Checkout: Error —', err.message);
        hidePopup('checkout-loading-popup');
        showPopup('checkout-error-popup');
    }
}

function setSuccessPopupText(title, desc, sub) {
    const titleEl = document.getElementById('checkout-success-title');
    const descEl  = document.getElementById('checkout-success-desc');
    const subEl   = document.getElementById('checkout-success-sub');
    if (titleEl) titleEl.textContent = title;
    if (descEl)  descEl.textContent  = desc;
    if (subEl)   subEl.textContent   = sub;
}

// Dipanggil dari onclick tombol di popup mode selection
export function startDummyCheckout() { runCheckout('dummy'); }
export function startRealCheckout()  { runCheckout('real');  }


// ============================================================
// MAIN CHECKOUT ENTRY POINT
// Dipanggil saat tombol Checkout diklik
// Hanya membuka popup pilihan mode — validasi dilakukan di runCheckout()
// ============================================================
export function initCheckout() {
    console.log('🛒 Checkout: Button clicked — showing mode selection');
    showPopup('checkout-mode-popup');
}


// ============================================================
// INIT — Wire up checkout button + expose functions globally
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
    const checkoutBtn = document.getElementById('summarySideMenuCheckoutButton');
    if (checkoutBtn) {
        checkoutBtn.addEventListener('click', initCheckout);
        console.log('✅ Checkout: Button listener attached');
    } else {
        console.warn('⚠️ Checkout: summarySideMenuCheckoutButton not found');
    }

    window.hideCheckoutModePopup    = hideCheckoutModePopup;
    window.hideCheckoutLoadingPopup = hideCheckoutLoadingPopup;
    window.hideCheckoutSuccessPopup = hideCheckoutSuccessPopup;
    window.hideCheckoutSoldoutPopup = hideCheckoutSoldoutPopup;
    window.hideCheckoutEmptyPopup   = hideCheckoutEmptyPopup;
    window.hideCheckoutErrorPopup   = hideCheckoutErrorPopup;
    window.startDummyCheckout       = startDummyCheckout;
    window.startRealCheckout        = startRealCheckout;
});
