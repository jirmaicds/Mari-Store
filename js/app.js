/* Mari Store — vanilla HTML/CSS/JS PWA
 * Mirrors the original Expo app: auth, product list, product management
 * with pricing tiers, and a "download to home screen" (PWA install) button.
 */
(function () {
  "use strict";

  const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.MARI_CONFIG;
  const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  // ---------- DOM helpers ----------
  const view = document.getElementById("view");
  const appbar = document.getElementById("appbar");
  const appbarTitle = document.getElementById("appbar-title");
  const installBtn = document.getElementById("install-btn");
  const toastEl = document.getElementById("toast");
  const installHint = document.getElementById("install-hint");
  const AUTH_PAGE = !appbar;

  function isEmail(s) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s).trim());
  }

  function authError(e) {
    const msg = (e && e.message) || "Something went wrong";
    return msg.replace(/email or phone/gi, "email");
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.hidden = true), 2600);
  }

  function fmt(n) {
    return Number(n).toFixed(2);
  }

  function normUnit(u) {
    return u === "pc/s" ? "pc/s" : "kg";
  }

  const UNIT_TOGGLE_HTML = `
    <div class="field unit-field">
      <label>Unit</label>
      <div class="unit-toggle" id="unitToggle">
        <button type="button" class="unit-opt" data-unit="kg">kg</button>
        <button type="button" class="unit-opt" data-unit="pc/s">pc/s</button>
      </div>
    </div>`;

  function setupUnitToggle(root, initialUnit) {
    let unit = normUnit(initialUnit);
    const toggle = root.querySelector("#unitToggle");
    const opts = toggle.querySelectorAll(".unit-opt");
    function paint() {
      opts.forEach((b) => b.classList.toggle("active", b.dataset.unit === unit));
    }
    opts.forEach((b) =>
      b.addEventListener("click", () => {
        unit = b.dataset.unit;
        paint();
      })
    );
    paint();
    return () => unit;
  }

  // ---------- App state ----------
  const state = { user: { id: "preview", email: "preview@example.com", fullName: "Preview", createdAt: new Date().toISOString() } };

  // ---------- Catalog (shared global list) ----------
  async function getCatalog() {
    const { data, error } = await supabase
      .from("catalog_items")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) {
      console.error(error);
      return [];
    }
    return (data || []).map((r) => ({
      id: r.id,
      name: r.name,
      customName: r.custom_name || "",
      image: r.image_uri || "",
      price: Number(r.price) || 0,
      marketPrice: Number(r.market_price) || 0,
      unit: r.unit === "pc/s" ? "pc/s" : "kg",
      createdAt: r.created_at,
    }));
  }

  async function upsertCatalogItem(item) {
    const row = {
      name: item.name,
      custom_name: item.customName || null,
      image_uri: item.image || null,
      price: item.price,
      market_price: item.marketPrice,
      unit: item.unit === "pc/s" ? "pc/s" : "kg",
      updated_by: state.user.id,
    };
    if (item.id) row.id = item.id;
    const { error } = await supabase.from("catalog_items").upsert(row);
    if (error) throw error;
    return row;
  }

  async function deleteCatalogItem(id) {
    const { error } = await supabase.from("catalog_items").delete().eq("id", id);
    if (error) throw error;
  }

  function mapUser(au) {
    return {
      id: au.id,
      email: au.email || "",
      fullName: (au.user_metadata && (au.user_metadata.username || au.user_metadata.full_name)) || "",
      createdAt: au.created_at || "",
    };
  }

  // Market prices are entered manually by users and stored in the shared
  // catalog_items table — no automatic / PDF price fetching.

  // ---------- Routing ----------
  const AUTH_ROUTES = ["#/login", "#/signup", "#/forgot"];
  const APP_ROUTES = ["#/"];

  function currentHash() {
    return location.hash || "#/";
  }

  function isAuthRoute(h) {
    return AUTH_ROUTES.includes(h);
  }

  function requiresAuth(h) {
    return APP_ROUTES.some((r) => (r.endsWith("/") ? h.startsWith(r) : h === r));
  }

  function router() {
    const h = currentHash();

    if (AUTH_PAGE) {
      if (h === "#/signup") return renderSignup();
      if (h === "#/forgot") return renderForgot();
      if (h === "#/login") return renderLogin();
      location.hash = "#/login";
      return;
    }

    if (isAuthRoute(h)) {
      location.hash = "#/";
      return;
    }

    const showAppChrome = !isAuthRoute(h);
    appbar.hidden = !showAppChrome;

    if (h === "#/" || h === "") {
      renderHome();
    } else if (h === "#/login") {
      renderLogin();
    } else if (h === "#/signup") {
      renderSignup();
    } else if (h === "#/forgot") {
      renderForgot();
    } else {
      renderHome();
    }
    window.scrollTo(0, 0);
  }

  const addFabFloat = document.getElementById("add-fab-float");
  if (addFabFloat) addFabFloat.addEventListener("click", () => openAddProductModal());

  const alertBtn = document.getElementById("alert-btn");
  if (alertBtn) alertBtn.addEventListener("click", openAlertModal);

  const pfpBtn = document.getElementById("pfp-btn");
  if (pfpBtn) pfpBtn.addEventListener("click", openProfileModal);

  if (appbarTitle) {
    appbarTitle.style.cursor = "pointer";
    appbarTitle.addEventListener("click", () => (location.hash = "#/"));
  }

  function updatePfp() {
    const initial = document.getElementById("pfp-initial");
    if (!initial) return;
    const u = state.user;
    const src = (u && (u.fullName || u.email)) || "M";
    initial.textContent = String(src).trim().charAt(0).toUpperCase() || "M";
  }

  // ---------- Auth screens ----------
  function renderLogin() {
    view.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card">
          <h1>Welcome Back</h1>
          <p class="subtitle">Sign in to manage your products</p>
          <input class="input" id="login" type="text" placeholder="Username" autocomplete="username" />
          <div class="pw-wrap">
            <input class="input" id="password" type="password" placeholder="Password" autocomplete="current-password" />
            <button type="button" class="pw-toggle" id="pwToggle" aria-label="Show password"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg></button>
          </div>
          <button class="btn btn-primary" id="submit">Sign In</button>
          <button class="btn-link" id="forgot">Forgot password?</button>
          <button class="btn-link" id="toSignup">Don't have an account? Sign up</button>
        </div>
      </div>`;
    const login = view.querySelector("#login");
    const password = view.querySelector("#password");
    const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>';
    const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    const pwToggle = view.querySelector("#pwToggle");
    pwToggle.addEventListener("click", () => {
      const show = password.type === "password";
      password.type = show ? "text" : "password";
      pwToggle.innerHTML = show ? EYE_OFF : EYE;
    });
    const submit = view.querySelector("#submit");
    submit.addEventListener("click", async () => {
      const loginVal = login.value.trim();
      if (!loginVal) {
        toast("Please enter your username.");
        return;
      }
      if (!password.value) {
        toast("Please enter your password.");
        return;
      }
      submit.disabled = true;
      submit.textContent = "Signing in...";
      try {
        let emailVal = loginVal;
        if (!isEmail(loginVal)) {
          const { data: lookedUp, error: lookupErr } = await supabase.rpc(
            "get_email_by_username",
            { p_username: loginVal }
          );
          if (lookupErr) throw lookupErr;
          if (!lookedUp) {
            toast("Username not found.");
            submit.disabled = false;
            submit.textContent = "Sign In";
            return;
          }
          emailVal = lookedUp;
        }
        const { error } = await supabase.auth.signInWithPassword({
          email: emailVal,
          password: password.value,
        });
        if (error) throw error;
        if (AUTH_PAGE) window.location.href = "app.html";
        else location.hash = "#/";
      } catch (e) {
        toast(authError(e));
        submit.disabled = false;
        submit.textContent = "Sign In";
      }
    });
    view.querySelector("#forgot").addEventListener("click", () => (location.hash = "#/forgot"));
    view.querySelector("#toSignup").addEventListener("click", () => (location.hash = "#/signup"));
  }

  function renderSignup() {
    view.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card">
          <h1>Create Account</h1>
          <p class="subtitle">Start managing your products</p>
          <input class="input" id="fullName" type="text" placeholder="Username" />
          <input class="input" id="email" type="email" placeholder="Email" autocomplete="email" />
          <input class="input" id="password" type="password" placeholder="Password" autocomplete="new-password" />
          <button class="btn btn-primary" id="submit">Sign Up</button>
          <button class="btn-link" id="toLogin">Already have an account? Sign in</button>
        </div>
      </div>`;
    const fullName = view.querySelector("#fullName");
    const email = view.querySelector("#email");
    const password = view.querySelector("#password");
    const submit = view.querySelector("#submit");
    submit.addEventListener("click", async () => {
      if (!fullName.value.trim()) {
        toast("Please enter your username.");
        return;
      }
      const emailVal = email.value.trim();
      if (!isEmail(emailVal)) {
        toast("Please enter a valid email address.");
        return;
      }
      if (!password.value) {
        toast("Please enter a password.");
        return;
      }
      submit.disabled = true;
      submit.textContent = "Creating...";
      try {
        const { error } = await supabase.auth.signUp({
          email: emailVal,
          password: password.value,
          options: { data: { username: fullName.value.trim() } },
        });
        if (error) throw error;
        toast("Check your email to confirm your account.");
        location.hash = "#/login";
      } catch (e) {
        toast(authError(e));
        submit.disabled = false;
        submit.textContent = "Sign Up";
      }
    });
    view.querySelector("#toLogin").addEventListener("click", () => (location.hash = "#/login"));
  }

  function renderForgot() {
    view.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card">
          <h1>Forgot Password?</h1>
          <p class="subtitle">Enter your email and we'll send you a reset link.</p>
          <input class="input" id="email" type="email" placeholder="Email" autocomplete="email" />
          <button class="btn btn-primary" id="submit">Send Reset Link</button>
          <button class="btn-link" id="toLogin">Back to sign in</button>
        </div>
      </div>`;
    const email = view.querySelector("#email");
    const submit = view.querySelector("#submit");
    submit.addEventListener("click", async () => {
      const emailVal = email.value.trim();
      if (!isEmail(emailVal)) {
        toast("Please enter a complete email address.");
        return;
      }
      submit.disabled = true;
      submit.textContent = "Sending...";
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(emailVal, {
          redirectTo: location.origin + location.pathname,
        });
        if (error) throw error;
        toast("Password reset instructions sent.");
        location.hash = "#/login";
      } catch (e) {
        toast(authError(e));
        submit.disabled = false;
        submit.textContent = "Send Reset Link";
      }
    });
    view.querySelector("#toLogin").addEventListener("click", () => (location.hash = "#/login"));
  }

  // ---------- Shared catalog (Supabase) ----------
  const CATALOG = [
    "Potato", "Kalamansi", "Kalabasa", "Sili", "Sili Green", "Lemon",
    "Kangkong", "Okra", "Talong", "Bawang", "Sibuyas", "Kamatis",
    "Pipino", "Brocoli", "Cabbage", "Carrots", "Bellpepper",
  ];

  let catalog = [];

  function catalogItems() {
    const m = {};
    catalog.forEach((it) => {
      m[it.name] = {
        id: it.id,
        customName: it.customName,
        image: it.image,
        price: it.price,
        marketPrice: it.marketPrice,
        unit: it.unit === "pc/s" ? "pc/s" : "kg",
      };
    });
    return m;
  }

  async function refreshCatalog() {
    catalog = await getCatalog();
    const have = new Set(catalog.map((c) => c.name));
    let changed = false;
    for (const name of CATALOG) {
      if (!have.has(name)) {
        try {
          await upsertCatalogItem({ name, price: 0, marketPrice: 0 });
          changed = true;
        } catch (e) {
          console.error("seed failed", name, e);
        }
      }
    }
    if (changed) catalog = await getCatalog();
  }

  async function renderHome() {
    appbarTitle.textContent = "Mari Store";
    view.innerHTML = `
      <a class="da-banner" id="daBanner" href="https://www.da.gov.ph/price-monitoring/" target="_blank" rel="noopener">
        <span class="da-text">Market Price</span>
        <svg class="da-arrow" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>
      </a>
      <div class="search-wrap">
        <svg class="search-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input class="input search-input" id="search" type="search" placeholder="Search products" />
      </div>
      <div class="product-grid" id="grid"></div>
      <button class="scroll-top-btn" id="scrollTop" aria-label="Scroll to top" hidden>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="6"/><polyline points="6 12 12 6 18 12"/></svg>
      </button>
      <div class="modal-overlay" id="modal" hidden></div>`;

    const grid = view.querySelector("#grid");
    const modal = view.querySelector("#modal");
    await refreshCatalog();
    let items = catalogItems();

    const alertBtn = document.getElementById("alert-btn");
    if (alertBtn) alertBtn.hidden = false;
    updateAlertBadge();

    function renderGrid(filter) {
      const q = (filter || "").trim().toLowerCase();
      const allNames = allProductNames(items);
      const names = allNames.filter((n) => n.toLowerCase().includes(q));
      if (!names.length) {
        grid.innerHTML = `<p class="subtle" style="padding:16px;width:100%">No products match "${esc(filter)}".</p>`;
        return;
      }
      grid.innerHTML = names
        .map((name) => {
          const st = items[name] || {};
          const price = st.price != null ? st.price : 0;
          const mkt = st.marketPrice != null ? st.marketPrice : 0;
          const unit = st.unit === "pc/s" ? "pc/s" : "kg";
          const media = st.image
            ? `<img src="${esc(st.image)}" alt="${esc(name)}" />`
            : `<div class="ph">${esc(name)}</div>`;
          const displayName = st.customName || name;
          return `
          <div class="product-card" data-name="${esc(name)}">
            <div class="card-media">${media}</div>
            <div class="card-body">
              <div class="card-name">${esc(displayName)}</div>
              <div class="card-prices">
                <div class="price-block">
                  <span class="plabel">Price</span>
                  <span class="pval">₱${fmt(price)}<span class="punit">/${unit}</span></span>
                </div>
                <div class="price-block">
                  <span class="plabel">Market</span>
                  <span class="pval">₱${fmt(mkt)}<span class="punit">/${unit}</span></span>
                </div>
              </div>
            </div>
          </div>`;
        })
        .join("");
      grid.querySelectorAll(".product-card").forEach((card) =>
        card.addEventListener("click", () => openModal(card.dataset.name))
      );
    }

    function openModal(name) {
      const st = items[name] || {};
      const displayName = st.customName || name;
      const price = st.price != null ? st.price : 0;
      const mkt = st.marketPrice != null ? st.marketPrice : 0;
      const unit = normUnit(st.unit);
      modal.innerHTML = `
        <div class="modal-card">
          <h2 class="modal-title">Configure Item</h2>
          <div class="image-btn" id="pickImage">${st.image ? "Change Picture" : "Upload Picture"}</div>
          <img class="preview" id="preview" ${st.image ? `src="${esc(st.image)}"` : "hidden"} />
          <input class="input" id="name" value="${esc(displayName)}" placeholder="Item name" />
          <div class="modal-row">
            <div class="field">
              <label>Your Price</label>
              <input class="input" id="price" type="number" step="0.01" min="0" value="${esc(price)}" inputmode="decimal" />
            </div>
            <div class="field">
              <label>Market Price</label>
              <input class="input" id="market" type="number" step="0.01" min="0" value="${esc(mkt)}" inputmode="decimal" />
            </div>
          </div>
          ${UNIT_TOGGLE_HTML}
          <div class="modal-actions">
            <button class="btn btn-danger" id="remove">Remove</button>
            <button class="btn btn-primary" id="save">Save</button>
          </div>
        </div>`;
      modal.hidden = false;
      const getUnit = setupUnitToggle(modal, unit);

      let imageUri = st.image || undefined;
      const pickImage = modal.querySelector("#pickImage");
      const preview = modal.querySelector("#preview");
      pickImage.addEventListener("click", () => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.addEventListener("change", () => {
          const file = input.files && input.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            imageUri = reader.result;
            preview.src = imageUri;
            preview.hidden = false;
            pickImage.textContent = "Change Picture";
          };
          reader.readAsDataURL(file);
        });
        input.click();
      });

      function close() {
        modal.hidden = true;
        modal.innerHTML = "";
      }

      modal.querySelector("#remove").addEventListener("click", async () => {
        if (items[name] && items[name].id) {
          try {
            await deleteCatalogItem(items[name].id);
            await refreshCatalog();
            items = catalogItems();
            close();
            updateAlertBadge();
            renderGrid(view.querySelector("#search").value);
          } catch (e) {
            toast(e.message || "Could not remove item");
          }
        } else {
          close();
        }
      });
      modal.addEventListener("click", (e) => {
        if (e.target === modal) close();
      });
      modal.querySelector("#save").addEventListener("click", async () => {
        const customName = modal.querySelector("#name").value.trim() || name;
        const priceVal = parseFloat(modal.querySelector("#price").value);
        const marketVal = parseFloat(modal.querySelector("#market").value);
        try {
          await upsertCatalogItem({
            id: items[name] && items[name].id,
            name,
            customName,
            image: imageUri,
            price: isNaN(priceVal) ? 0 : priceVal,
            marketPrice: isNaN(marketVal) ? 0 : marketVal,
            unit: getUnit(),
          });
          await refreshCatalog();
          items = catalogItems();
        } catch (e) {
          toast(e.message || "Could not save item");
        }
        close();
        updateAlertBadge();
        renderGrid(view.querySelector("#search").value);
      });
    }

    function openAddModal() {
      openAddProductModal();
    }

    const scrollTop = view.querySelector("#scrollTop");
    scrollTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    const onScroll = () => {
      scrollTop.hidden = window.scrollY < 200;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    renderGrid("");
    view.querySelector("#search").addEventListener("input", (e) => renderGrid(e.target.value));
  }

  function openAddProductModal(onSaved) {
    const app = document.getElementById("app");
    let overlay = document.getElementById("addProductModal");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "addProductModal";
      overlay.className = "modal-overlay";
      overlay.hidden = true;
      app.appendChild(overlay);
    }
    overlay.innerHTML = `
      <div class="modal-card">
        <h2 class="modal-title">Add Item</h2>
        <div class="image-btn" id="pickImage">Upload Picture</div>
        <img class="preview" id="preview" hidden />
        <input class="input" id="name" placeholder="Item name" />
        <div class="modal-row">
          <div class="field">
            <label>Your Price</label>
            <input class="input" id="price" type="number" step="0.01" min="0" placeholder="0.00" inputmode="decimal" />
          </div>
          <div class="field">
            <label>Market Price</label>
            <input class="input" id="market" type="number" step="0.01" min="0" placeholder="0.00" inputmode="decimal" />
          </div>
        </div>
        ${UNIT_TOGGLE_HTML}
        <div class="modal-actions">
          <button class="btn btn-secondary" id="cancel">Cancel</button>
          <button class="btn btn-primary" id="save">Save</button>
        </div>
      </div>`;
    overlay.hidden = false;
    const getUnit = setupUnitToggle(overlay, "kg");

    let imageUri = undefined;
    const pickImage = overlay.querySelector("#pickImage");
    const preview = overlay.querySelector("#preview");
    pickImage.addEventListener("click", () => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.addEventListener("change", () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          imageUri = reader.result;
          preview.src = imageUri;
          preview.hidden = false;
          pickImage.textContent = "Change Picture";
        };
        reader.readAsDataURL(file);
      });
      input.click();
    });

    function close() {
      overlay.hidden = true;
      overlay.innerHTML = "";
    }

    overlay.querySelector("#cancel").addEventListener("click", close);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    overlay.querySelector("#save").addEventListener("click", async () => {
      const name = overlay.querySelector("#name").value.trim();
      if (!name) {
        toast("Item name is required.");
        return;
      }
      const priceVal = parseFloat(overlay.querySelector("#price").value);
      const marketVal = parseFloat(overlay.querySelector("#market").value);
      try {
        await upsertCatalogItem({
          name,
          customName: name,
          image: imageUri,
          price: isNaN(priceVal) ? 0 : priceVal,
          marketPrice: isNaN(marketVal) ? 0 : marketVal,
          unit: getUnit(),
        });
        await refreshCatalog();
      } catch (e) {
        toast(e.message || "Could not add item");
      }
      close();
      updateAlertBadge();
      if (typeof onSaved === "function") onSaved();
      else if (currentHash() === "#/" || currentHash() === "") renderHome();
    });
  }

  function allProductNames(items) {
    const customNames = Object.keys(items).filter((n) => !CATALOG.includes(n));
    return customNames.reverse().concat(CATALOG);
  }

  function missingPriceNames(items) {
    return allProductNames(items).filter((name) => {
      const st = items[name] || {};
      const price = st.price != null ? st.price : 0;
      return !price || isNaN(price);
    });
  }

  function updateAlertBadge() {
    const badge = document.getElementById("alertBadge");
    const btn = document.getElementById("alert-btn");
    if (!badge || !btn) return;
    const count = missingPriceNames(catalogItems()).length;
    if (count > 0) {
      badge.textContent = count > 9 ? "9+" : String(count);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  function openAlertModal() {
    const app = document.getElementById("app");
    let overlay = document.getElementById("alertModal");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "alertModal";
      overlay.className = "modal-overlay";
      overlay.hidden = true;
      app.appendChild(overlay);
    }
    const items = catalogItems();
    const missing = missingPriceNames(items);
    const list = missing.length
      ? missing
          .map((name) => {
            const st = items[name] || {};
            const displayName = st.customName || name;
            return `<div class="alert-item" data-name="${esc(name)}">${esc(displayName)}</div>`;
          })
          .join("")
      : `<p class="subtle" style="padding:8px 0">All products have prices set.</p>`;
    overlay.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h2 class="modal-title">Products Without Price</h2>
          <button class="modal-close" id="close" aria-label="Close">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
          </button>
        </div>
        <div class="alert-list">${list}</div>
      </div>`;
    overlay.hidden = false;

    function close() {
      overlay.hidden = true;
      overlay.innerHTML = "";
    }

    overlay.querySelector("#close").addEventListener("click", close);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    overlay.querySelectorAll(".alert-item").forEach((el) => {
      el.addEventListener("click", () => {
        const name = el.dataset.name;
        close();
        openProductConfigModal(name, () => {
          if (currentHash() === "#/" || currentHash() === "") renderHome();
        });
      });
    });
  }

  function openProductConfigModal(name, onSaved) {
    const app = document.getElementById("app");
    let overlay = document.getElementById("configModal");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "configModal";
      overlay.className = "modal-overlay";
      overlay.hidden = true;
      app.appendChild(overlay);
    }
    const items = catalogItems();
    const st = items[name] || {};
    const displayName = st.customName || name;
    const price = st.price != null ? st.price : 0;
    const mkt = st.marketPrice != null ? st.marketPrice : 0;
    const unit = normUnit(st.unit);
    overlay.innerHTML = `
      <div class="modal-card">
        <h2 class="modal-title">Configure Item</h2>
        <div class="image-btn" id="pickImage">${st.image ? "Change Picture" : "Upload Picture"}</div>
        <img class="preview" id="preview" ${st.image ? `src="${esc(st.image)}"` : "hidden"} />
        <input class="input" id="name" value="${esc(displayName)}" placeholder="Item name" />
        <div class="modal-row">
          <div class="field">
            <label>Your Price</label>
            <input class="input" id="price" type="number" step="0.01" min="0" value="${esc(price)}" inputmode="decimal" />
          </div>
          <div class="field">
            <label>Market Price</label>
            <input class="input" id="market" type="number" step="0.01" min="0" value="${esc(mkt)}" inputmode="decimal" />
          </div>
        </div>
        ${UNIT_TOGGLE_HTML}
        <div class="modal-actions">
          <button class="btn btn-secondary" id="cancel">Cancel</button>
          <button class="btn btn-primary" id="save">Save</button>
        </div>
      </div>`;
    overlay.hidden = false;
    const getUnit = setupUnitToggle(overlay, unit);

    let imageUri = st.image || undefined;
    const pickImage = overlay.querySelector("#pickImage");
    const preview = overlay.querySelector("#preview");
    pickImage.addEventListener("click", () => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.addEventListener("change", () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          imageUri = reader.result;
          preview.src = imageUri;
          preview.hidden = false;
          pickImage.textContent = "Change Picture";
        };
        reader.readAsDataURL(file);
      });
      input.click();
    });

    function close() {
      overlay.hidden = true;
      overlay.innerHTML = "";
    }

    overlay.querySelector("#cancel").addEventListener("click", close);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    overlay.querySelector("#save").addEventListener("click", async () => {
      const customName = overlay.querySelector("#name").value.trim() || name;
      const priceVal = parseFloat(overlay.querySelector("#price").value);
      const marketVal = parseFloat(overlay.querySelector("#market").value);
      try {
        await upsertCatalogItem({
          id: items[name] && items[name].id,
          name,
          customName,
          image: imageUri,
          price: isNaN(priceVal) ? 0 : priceVal,
          marketPrice: isNaN(marketVal) ? 0 : marketVal,
          unit: getUnit(),
        });
        await refreshCatalog();
      } catch (e) {
        toast(e.message || "Could not save item");
      }
      close();
      updateAlertBadge();
      if (typeof onSaved === "function") onSaved();
    });
  }

  // Product management / pricing tiers removed — consolidated into the shared catalog.

  // ---------- Profile (modal) ----------
  function openProfileModal() {
    const app = document.getElementById("app");
    let overlay = document.getElementById("profileModal");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "profileModal";
      overlay.className = "modal-overlay";
      overlay.hidden = true;
      app.appendChild(overlay);
    }
    const u = state.user;
    overlay.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h2 class="modal-title">Profile</h2>
          <button class="modal-close" id="close" aria-label="Close">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
          </button>
        </div>
        <div class="profile-card">
          <div class="label">Name</div>
          <div class="value">${esc(u.fullName || "—")}</div>
          <div class="divider"></div>
          <div class="label">Email</div>
          <div class="value">${esc(u.email || "—")}</div>
          <div class="divider"></div>
          <div class="label">Password</div>
          <div class="value password-row">
            <span id="pwMask">••••••••</span>
            <button class="btn-link" id="changePw">Change</button>
          </div>
        </div>
        <div style="padding:0 16px;margin-top:16px">
          <button class="btn btn-secondary" id="install2">Add Mari Store to Home Screen</button>
          <button class="btn btn-danger" id="logout" style="margin-top:12px">Logout</button>
        </div>
      </div>`;
    overlay.hidden = false;

    function close() {
      overlay.hidden = true;
      overlay.innerHTML = "";
    }

    overlay.querySelector("#close").addEventListener("click", close);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    overlay.querySelector("#logout").addEventListener("click", async () => {
      if (!confirm("Are you sure you want to sign out?")) return;
      await supabase.auth.signOut();
      location.reload();
    });
    overlay.querySelector("#install2").addEventListener("click", triggerInstall);
    overlay.querySelector("#changePw").addEventListener("click", async () => {
      const pw = prompt("Enter a new password (min 6 characters):");
      if (!pw) return;
      if (pw.length < 6) {
        toast("Password must be at least 6 characters.");
        return;
      }
      try {
        const { error } = await supabase.auth.updateUser({ password: pw });
        if (error) throw error;
        toast("Password updated.");
      } catch (e) {
        toast(authError(e));
      }
    });
  }

  // ---------- PWA install ----------
  let deferredPrompt = null;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (!isStandalone) installBtn.hidden = false;
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installBtn.hidden = true;
  });

  function triggerInstall() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(() => {
        deferredPrompt = null;
        installBtn.hidden = true;
      });
    } else if (isIOS && !isStandalone) {
      showInstallHint(
        "Tap the Share button (the square with an arrow) at the bottom of the screen, then choose “Add to Home Screen”."
      );
    } else {
      showInstallHint(
        "Your browser doesn't support one-tap install. Open the browser menu and choose “Add to Home Screen” (or “Install app”)."
      );
    }
  }

  if (installBtn) installBtn.addEventListener("click", triggerInstall);

  function showInstallHint(text) {
    document.getElementById("install-hint-text").textContent = text;
    installHint.hidden = false;
  }
  const installHintClose = document.getElementById("install-hint-close");
  if (installHintClose) installHintClose.addEventListener("click", () => (installHint.hidden = true));

  // Reveal manual install entry on iOS even without beforeinstallprompt.
  if (installBtn && isIOS && !isStandalone && !deferredPrompt) {
    installBtn.hidden = false;
    installBtn.querySelector(".install-icon").textContent = "＋";
    installBtn.lastChild.textContent = " Add to Home";
  }

  // ---------- Service worker ----------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // ---------- Bootstrap ----------
  supabase.auth.getSession().then(({ data: { session } }) => {
    if (session) state.user = mapUser(session.user);
    updatePfp();
    if (AUTH_PAGE) {
      if (!isAuthRoute(currentHash())) location.hash = "#/login";
      else router();
    } else {
      if (!session) {
        window.location.href = "index.html#/login";
        return;
      }
      if (isAuthRoute(currentHash())) location.hash = "#/";
      else router();
    }
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    if (session) state.user = mapUser(session.user);
    else state.user = { id: null, email: "", fullName: "", createdAt: "" };
    updatePfp();
    if (AUTH_PAGE) {
      if (!isAuthRoute(currentHash())) location.hash = "#/login";
      else router();
    } else {
      if (!session) {
        window.location.href = "index.html#/login";
        return;
      }
      router();
    }
  });

  window.addEventListener("hashchange", router);
})();
