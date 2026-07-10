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
  const tabbar = document.getElementById("tabbar");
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

  // ---------- App state ----------
  const state = { user: null };

  // ---------- Data layer ----------
  async function getProducts(userId) {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) {
      console.error(error);
      return [];
    }
    return (data || []).map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      imageUri: r.image_uri,
      userId: r.user_id,
      marketPrice: r.market_price,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      pricingTiers: [],
    }));
  }

  async function addProduct(p) {
    const { data, error } = await supabase
      .from("products")
      .insert({
        name: p.name,
        description: p.description,
        image_uri: p.imageUri,
        user_id: p.userId,
        market_price: p.marketPrice,
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async function updateProduct(id, u) {
    const payload = {};
    if (u.name !== undefined) payload.name = u.name;
    if (u.description !== undefined) payload.description = u.description;
    if (u.imageUri !== undefined) payload.image_uri = u.imageUri;
    if (u.marketPrice !== undefined) payload.market_price = u.marketPrice;
    const { error } = await supabase.from("products").update(payload).eq("id", id);
    if (error) throw error;
  }

  async function deleteProduct(id) {
    const { error } = await supabase.from("products").delete().eq("id", id);
    if (error) throw error;
  }

  async function getTiers(productId) {
    const { data, error } = await supabase
      .from("pricing_tiers")
      .select("*")
      .eq("product_id", productId)
      .order("min_qty", { ascending: true });
    if (error) return [];
    return (data || []).map((r) => ({
      id: r.id,
      productId: r.product_id,
      minQty: r.min_qty,
      price: r.price,
    }));
  }

  async function upsertTier(t) {
    const { error } = await supabase.from("pricing_tiers").upsert({
      id: t.id,
      product_id: t.productId,
      min_qty: t.minQty,
      price: t.price,
    });
    if (error) throw error;
  }

  async function deleteTier(id) {
    const { error } = await supabase.from("pricing_tiers").delete().eq("id", id);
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

  // ---------- Routing ----------
  const AUTH_ROUTES = ["#/login", "#/signup", "#/forgot"];
  const APP_ROUTES = ["#/", "#/products", "#/profile", "#/product/"];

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

    if (!state.user) {
      window.location.href = "index.html";
      return;
    }
    if (isAuthRoute(h)) {
      location.hash = "#/";
      return;
    }

    const showAppChrome = !isAuthRoute(h);
    appbar.hidden = !showAppChrome;
    tabbar.hidden = !showAppChrome;

    if (h.startsWith("#/product/")) {
      const id = decodeURIComponent(h.replace("#/product/", ""));
      renderProductDetail(id);
    } else if (h === "#/" || h === "") {
      renderHome();
    } else if (h === "#/products") {
      renderProducts();
    } else if (h === "#/profile") {
      renderProfile();
    } else if (h === "#/login") {
      renderLogin();
    } else if (h === "#/signup") {
      renderSignup();
    } else if (h === "#/forgot") {
      renderForgot();
    } else {
      renderHome();
    }
    updateTabs();
    window.scrollTo(0, 0);
  }

  function updateTabs() {
    if (!tabbar) return;
    const h = currentHash();
    const tabs = tabbar.querySelectorAll(".tab");
    const map = { "#/": 0, "#/products": 1, "#/profile": 2 };
    let active = map["#/"];
    if (h === "#/products") active = 1;
    else if (h === "#/profile") active = 2;
    else if (h.startsWith("#/product/")) active = 0;
    tabs.forEach((t, i) => t.classList.toggle("active", i === active));
  }

  if (tabbar) {
    tabbar.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => (location.hash = btn.dataset.route));
    });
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

  // ---------- Home / product list ----------
  async function renderHome() {
    appbarTitle.textContent = "Mari Store";
    view.innerHTML = `<p class="section-title">Products</p><div id="list"><p class="subtle" style="padding:16px">Loading…</p></div>`;
    const list = view.querySelector("#list");
    const products = await getProducts(state.user.id);
    if (!products.length) {
      list.innerHTML = `
        <div class="empty">
          <h2>No products yet</h2>
          <p>Add your first product to start tracking prices.</p>
          <button class="btn btn-primary" id="cta" style="max-width:220px;margin:0 auto;">Add Product</button>
        </div>`;
      list.querySelector("#cta").addEventListener("click", () => (location.hash = "#/products"));
      return;
    }
    list.innerHTML = products.map(productCardHTML).join("");
    list.querySelectorAll(".product-card").forEach((card, i) => {
      card.addEventListener("click", () => (location.hash = "#/product/" + encodeURIComponent(products[i].id)));
      card.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        location.hash = "#/product/" + encodeURIComponent(products[i].id);
      });
    });
  }

  function productCardHTML(p) {
    const best = (p.pricingTiers || []).slice().sort((a, b) => a.minQty - b.minQty)[0];
    const media = p.imageUri
      ? `<img src="${esc(p.imageUri)}" alt="${esc(p.name)}" />`
      : `<div class="ph">No Image</div>`;
    const price = best
      ? `<div class="tier">Your price (min): $${fmt(best.price)}</div>`
      : `<div class="noprice">No pricing set</div>`;
    return `
      <div class="product-card">
        ${media}
        <div class="content">
          <div class="name">${esc(p.name)}</div>
          <div class="market">Market: $${fmt(p.marketPrice)}</div>
          ${price}
        </div>
      </div>`;
  }

  // ---------- Product management ----------
  async function renderProducts() {
    appbarTitle.textContent = "Products";
    view.innerHTML = `
      <p class="section-title" id="formTitle">Add Product</p>
      <div class="card">
        <input class="input" id="name" placeholder="Product name" />
        <textarea class="input" id="description" placeholder="Description"></textarea>
        <input class="input" id="marketPrice" type="number" step="0.01" min="0" placeholder="Market price" inputmode="decimal" />
        <div class="image-btn" id="pickImage">${imageUri ? "Change Image" : "Pick Image"}</div>
        <img class="preview" id="preview" ${imageUri ? `src="${esc(imageUri)}"` : "hidden"} />
        <button class="btn btn-primary" id="save">Save Product</button>
        <div id="tierArea"></div>
      </div>
      <p class="section-title" style="margin-top:32px">Your Products</p>
      <div id="manageList"></div>`;

    let imageUri = undefined;
    const pickImage = view.querySelector("#pickImage");
    const preview = view.querySelector("#preview");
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
          pickImage.textContent = "Change Image";
        };
        reader.readAsDataURL(file);
      });
      input.click();
    });

    let editingId = null;

    const saveBtn = view.querySelector("#save");
    saveBtn.addEventListener("click", async () => {
      const name = view.querySelector("#name").value.trim();
      const description = view.querySelector("#description").value.trim();
      const marketPrice = parseFloat(view.querySelector("#marketPrice").value);
      if (!name || isNaN(marketPrice) || marketPrice <= 0) {
        toast("Name and a valid market price are required.");
        return;
      }
      saveBtn.disabled = true;
      try {
        if (editingId) {
          await updateProduct(editingId, { name, description, marketPrice, imageUri });
          toast("Product updated.");
        } else {
          const created = await addProduct({ name, description, userId: state.user.id, marketPrice, imageUri });
          editingId = created.id;
          view.querySelector("#formTitle").textContent = "Edit Product";
          saveBtn.textContent = "Update Product";
          await loadTiers(editingId);
        }
        await refreshManageList();
      } catch (e) {
        toast(e.message || "Could not save product");
      } finally {
        saveBtn.disabled = false;
      }
    });

    async function loadTiers(productId) {
      const area = view.querySelector("#tierArea");
      const tiers = await getTiers(productId);
      area.innerHTML = pricingTierHTML(tiers, productId);
      wireTiers(area, productId, () => loadTiers(productId));
    }

    async function refreshManageList() {
      const products = await getProducts(state.user.id);
      const ml = view.querySelector("#manageList");
      ml.innerHTML = products
        .map(
          (p) => `
        <div class="manage-item" data-id="${esc(p.id)}">
          <div>
            <div class="mi-name">${esc(p.name)}</div>
            <div class="mi-price">$${fmt(p.marketPrice)}</div>
          </div>
          <button class="action edit" data-id="${esc(p.id)}">Edit</button>
          <button class="action del" data-id="${esc(p.id)}">Delete</button>
        </div>`
        )
        .join("");
      ml.querySelectorAll(".edit").forEach((b) =>
        b.addEventListener("click", async () => {
          const p = (await getProducts(state.user.id)).find((x) => x.id === b.dataset.id);
          if (!p) return;
          view.querySelector("#name").value = p.name;
          view.querySelector("#description").value = p.description || "";
          view.querySelector("#marketPrice").value = p.marketPrice;
          imageUri = p.imageUri;
          if (imageUri) {
            preview.src = imageUri;
            preview.hidden = false;
            pickImage.textContent = "Change Image";
          }
          editingId = p.id;
          view.querySelector("#formTitle").textContent = "Edit Product";
          saveBtn.textContent = "Update Product";
          await loadTiers(p.id);
        })
      );
      ml.querySelectorAll(".del").forEach((b) =>
        b.addEventListener("click", async () => {
          if (!confirm("Remove this product?")) return;
          await deleteProduct(b.dataset.id);
          if (editingId === b.dataset.id) {
            editingId = null;
            view.querySelector("#formTitle").textContent = "Add Product";
            saveBtn.textContent = "Save Product";
            view.querySelector("#tierArea").innerHTML = "";
            imageUri = undefined;
            preview.hidden = true;
            pickImage.textContent = "Pick Image";
            view.querySelector("#name").value = "";
            view.querySelector("#description").value = "";
            view.querySelector("#marketPrice").value = "";
          }
          await refreshManageList();
        })
      );
    }

    await refreshManageList();
  }

  function pricingTierHTML(tiers, productId) {
    const rows = tiers
      .map(
        (t) => `
      <div class="tier-row">
        <div>Qty ≥ <b>${esc(t.minQty)}</b> → <span class="price">$${fmt(t.price)}</span></div>
        <button class="del" data-id="${esc(t.id)}">Delete</button>
      </div>`
      )
      .join("");
    return `
      <div class="card" style="margin:12px 16px;">
        <p class="section-title" style="margin:0 0 12px">Pricing Tiers (Qty → Price)</p>
        <div class="tier-input-row">
          <div class="field">
            <label>QTY</label>
            <input class="input" id="tierQty" type="number" min="1" placeholder="Min qty" inputmode="numeric" />
          </div>
          <div class="field">
            <label>Price</label>
            <input class="input" id="tierPrice" type="number" step="0.01" min="0" placeholder="0.00" inputmode="decimal" />
          </div>
          <button class="tier-add" id="tierAdd">Add</button>
        </div>
        <div style="margin-top:12px">
          ${tiers.length ? rows : '<p class="subtle" style="font-style:italic">No pricing tiers set.</p>'}
        </div>
      </div>`;
  }

  function wireTiers(area, productId, reload) {
    area.querySelector("#tierAdd").addEventListener("click", async () => {
      const qty = parseInt(area.querySelector("#tierQty").value, 10);
      const price = parseFloat(area.querySelector("#tierPrice").value);
      if (!qty || qty <= 0) return toast("Enter a valid quantity.");
      if (isNaN(price) || price <= 0) return toast("Enter a valid price.");
      try {
        await upsertTier({ productId, minQty: qty, price });
        await reload();
      } catch (e) {
        toast(e.message || "Could not save tier");
      }
    });
    area.querySelectorAll(".del").forEach((b) =>
      b.addEventListener("click", async () => {
        if (!confirm("Remove this pricing tier?")) return;
        await deleteTier(b.dataset.id);
        await reload();
      })
    );
  }

  // ---------- Product detail ----------
  async function renderProductDetail(id) {
    appbarTitle.textContent = "Product Detail";
    const products = await getProducts(state.user.id);
    const product = products.find((p) => p.id === id);
    if (!product) {
      view.innerHTML = `<div class="empty"><h2>Product not found.</h2><button class="btn btn-secondary" id="back">Back</button></div>`;
      view.querySelector("#back").addEventListener("click", () => (location.hash = "#/"));
      return;
    }
    const tiers = await getTiers(product.id);
    product.pricingTiers = tiers;
    const best = tiers.slice().sort((a, b) => a.minQty - b.minQty)[0];
    const yourPrice = best ? best.price : product.marketPrice;

    const media = product.imageUri
      ? `<img class="detail-img" src="${esc(product.imageUri)}" alt="${esc(product.name)}" />`
      : `<div class="detail-img ph">No Image</div>`;
    const savings = product.marketPrice - yourPrice;
    const percent = product.marketPrice > 0 ? ((savings / product.marketPrice) * 100).toFixed(1) : "0.0";

    view.innerHTML = `
      <h1 class="detail-title">${esc(product.name)}</h1>
      ${media}
      <p class="detail-desc">${esc(product.description || "No description provided.")}</p>
      <div class="card">
        <div class="price-row">
          <div class="price-box">
            <div class="label">Market price</div>
            <div class="value">$${fmt(product.marketPrice)}</div>
          </div>
          <div class="price-divider"></div>
          <div class="price-box">
            <div class="label">Your price</div>
            <div class="value primary">$${fmt(yourPrice)}</div>
          </div>
        </div>
        <div class="savings-row">You save: <b>$${fmt(savings)} (${percent}%)</b></div>
      </div>
      ${!best ? `<div class="alert"><div class="badge">!</div><div><div class="a-title">No Pricing Set</div><div class="a-sub">"${esc(product.name)}" has no pricing tiers. Add one so customers can see offers.</div></div></div>` : ""}
      <div id="tierArea"></div>`;

    const area = view.querySelector("#tierArea");
    const reloadTiers = async () => {
      const t = await getTiers(product.id);
      area.innerHTML = pricingTierHTML(t, product.id);
      wireTiers(area, product.id, reloadTiers);
    };
    area.innerHTML = pricingTierHTML(tiers, product.id);
    wireTiers(area, product.id, reloadTiers);
  }

  // ---------- Profile ----------
  async function renderProfile() {
    appbarTitle.textContent = "Profile";
    const u = state.user;
    view.innerHTML = `
      <div class="profile-card">
        <div class="label">Email</div>
        <div class="value">${esc(u.email || "—")}</div>
        <div class="divider"></div>
        <div class="label">Name</div>
        <div class="value">${esc(u.fullName || "—")}</div>
        <div class="divider"></div>
        <div class="label">Member since</div>
        <div class="value">${u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "—"}</div>
      </div>
      <div style="padding:0 16px">
        <button class="btn btn-secondary" id="install2">Add Mari Store to Home Screen</button>
        <button class="btn btn-danger" id="logout" style="margin-top:12px">Logout</button>
      </div>`;
    view.querySelector("#logout").addEventListener("click", async () => {
      if (!confirm("Are you sure you want to sign out?")) return;
      await supabase.auth.signOut();
      window.location.href = "index.html";
    });
    view.querySelector("#install2").addEventListener("click", triggerInstall);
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
    state.user = session ? mapUser(session.user) : null;
    if (AUTH_PAGE) {
      if (state.user) {
        window.location.href = "app.html";
        return;
      }
      if (!isAuthRoute(currentHash())) location.hash = "#/login";
      else router();
    } else {
      if (!state.user) {
        window.location.href = "index.html";
        return;
      }
      if (isAuthRoute(currentHash())) location.hash = "#/";
      else router();
    }
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    state.user = session ? mapUser(session.user) : null;
    if (AUTH_PAGE) {
      if (state.user) window.location.href = "app.html";
      else if (!isAuthRoute(currentHash())) location.hash = "#/login";
      else router();
    } else {
      if (!state.user) window.location.href = "index.html";
      else router();
    }
  });

  window.addEventListener("hashchange", router);
})();
