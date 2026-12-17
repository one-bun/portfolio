// ---------- Password-protected case study (Dori Labs) ----------
// The case study is published only as encrypted files in assets/dorilabs/ (built by a private script).
// The password is never stored here: it derives a key (PBKDF2), a verifier hash catches wrong passwords,
// and the page and images are decrypted in the browser with AES-CBC (Web Crypto).
// Once unlocked, the key is kept in sessionStorage so it stays open for the rest of the visit (this tab only).
(function lock() {
  const DIR = "assets/dorilabs/";
  const STORE = "dori-key";
  const enc = new TextEncoder();
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const unhex = (s) => new Uint8Array(s.match(/../g).map((h) => parseInt(h, 16)));
  let manifest;
  const getManifest = async () => manifest || (manifest = await (await fetch(DIR + "manifest.json")).json());

  const storedKey = () => { try { return sessionStorage.getItem(STORE); } catch { return null; } };
  const storeKey = (k) => { try { sessionStorage.setItem(STORE, k); } catch {} };
  const forgetKey = () => { try { sessionStorage.removeItem(STORE); } catch {} };

  // Returns the AES key as hex if the password is right, otherwise null
  async function keyFromPassword(password) {
    const m = await getManifest();
    const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: unhex(m.salt), iterations: m.iter }, base, 512));
    const check = hex(await crypto.subtle.digest("SHA-256", bits.slice(32)));
    return check === m.check ? hex(bits.slice(0, 32)) : null;
  }

  async function decrypt(keyHex, path) {
    const key = await crypto.subtle.importKey("raw", unhex(keyHex), "AES-CBC", false, ["decrypt"]);
    const data = new Uint8Array(await (await fetch(DIR + path)).arrayBuffer());
    return crypto.subtle.decrypt({ name: "AES-CBC", iv: data.slice(0, 16) }, key, data.slice(16));
  }

  // Wires a password form: calls onUnlock(keyHex) when the password is right
  function wireForm(form, onUnlock) {
    const input = form.querySelector("input");
    const error = form.querySelector(".lock__error");
    const button = form.querySelector("button[type=submit]");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!input.value) { input.focus(); return; }
      button.disabled = true; error.hidden = true;
      try {
        const key = await keyFromPassword(input.value);
        if (!key) { error.hidden = false; input.select(); return; }
        storeKey(key);
        await onUnlock(key);
      } catch (err) {
        error.textContent = "Something went wrong. Please try again.";
        error.hidden = false;
      } finally {
        button.disabled = false;
      }
    });
  }

  // ----- Work page: the card opens a password dialog -----
  const card = document.querySelector("[data-lock]");
  const dialog = document.querySelector(".lock-dialog");
  if (card && dialog) {
    const form = dialog.querySelector("form");
    card.addEventListener("click", (e) => {
      if (storedKey()) return; // already unlocked in this tab: go straight to the case study
      e.preventDefault();
      dialog.showModal();
      form.querySelector("input").focus();
    });
    dialog.querySelector(".lock__close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); }); // click the backdrop to close
    wireForm(form, async () => { location.href = card.getAttribute("href"); });
  }

  // ----- Case-study page: decrypt the content in place -----
  const main = document.querySelector("[data-locked-main]");
  if (!main) return;
  const loadSiteScript = () => {
    const s = document.createElement("script");
    s.src = "script.js";
    document.body.appendChild(s);
  };

  async function reveal(key) {
    const html = new TextDecoder().decode(await decrypt(key, "content.bin"));
    main.innerHTML = html;
    main.removeAttribute("data-locked-main");
    document.body.classList.remove("is-locked");
    // images: decrypt each one into a blob URL
    main.querySelectorAll("img[data-enc]").forEach(async (img) => {
      const buf = await decrypt(key, img.dataset.enc + ".bin");
      img.src = URL.createObjectURL(new Blob([buf], { type: "image/png" }));
    });
    loadSiteScript(); // side menu, footer clock, etc. (needs the sections in the page)
    if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
  }

  const form = main.querySelector(".lock");
  wireForm(form, reveal);
  const saved = storedKey();
  if (saved) {
    reveal(saved).catch(() => { forgetKey(); form.hidden = false; }); // e.g. the files were rebuilt with a new password
  } else {
    form.hidden = false;
    form.querySelector("input").focus();
  }
})();
