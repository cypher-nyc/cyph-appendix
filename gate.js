/* ═══ cyph-appendix: access gate (real encryption) ═══
   The appendix ships only as AES-256-GCM ciphertext (payload.enc.json): the PDF built from
   content/latex/ (gitignored), encrypted by build/encrypt.mjs. The password you type derives the key
   in the browser (Web Crypto, PBKDF2-SHA256); a wrong password fails the GCM tag and reveals nothing.
   Every file on the public host is downloadable; without the password the appendix is not readable.

   Localhost bypass: running locally, content/latex/appendix.pdf exists, so it is read directly with no
   password and no rebuild. On the deployed host content/ is absent, and the gate is the only way in.

   The decrypted bytes go to reader.js (window.AppendixReader.open), which draws the sheet. */

(function () {
  var host = location.hostname;
  var isLocal = host === "localhost" || host === "127.0.0.1" || host === "";
  var LOCAL_PDF = "content/latex/appendix.pdf";

  var KDF = { iter: 250000, hash: "SHA-256" }; // mirrors build/encrypt.mjs

  function bytesFromB64(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function deriveKey(password, salt) {
    var baseKey = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt, iterations: KDF.iter, hash: KDF.hash },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
  }

  async function decryptPayload(payload, password) {
    if (payload.kind !== "pdf") throw new Error("payload is not the appendix pdf");
    var key = await deriveKey(password, bytesFromB64(payload.salt));
    return crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytesFromB64(payload.iv) },
      key,
      bytesFromB64(payload.ct)
    );
  }

  // reader.js is a module and may load after this script; wait for it.
  function readerReady() {
    if (window.AppendixReader) return Promise.resolve(window.AppendixReader);
    return new Promise(function (resolve) {
      window.addEventListener(
        "appendix-reader-ready",
        function () {
          resolve(window.AppendixReader);
        },
        { once: true }
      );
    });
  }

  async function mount(bytes) {
    var reader = await readerReady();
    document.body.classList.add("authed");
    var gate = document.getElementById("auth-gate");
    if (gate) gate.remove();
    await reader.open(bytes);
  }

  async function loadEncrypted() {
    var res = await fetch("payload.enc.json", { cache: "no-store" });
    if (!res.ok) throw new Error("payload not found");
    return res.json();
  }

  async function loadLocal() {
    var res = await fetch(LOCAL_PDF, { cache: "no-store" });
    if (!res.ok) throw new Error("local pdf not found");
    return res.arrayBuffer();
  }

  function showError(msg) {
    var err = document.getElementById("auth-err");
    if (err) err.textContent = msg;
  }

  function setBusy(busy) {
    var btn = document.querySelector("#auth-form button");
    var input = document.getElementById("auth-input");
    if (btn) btn.disabled = busy;
    if (input) input.disabled = busy;
    if (btn) btn.textContent = busy ? "opening" : "enter";
  }

  document.addEventListener("DOMContentLoaded", function () {
    // Local authoring: read the built PDF directly, skip the gate.
    if (isLocal) {
      loadLocal()
        .then(mount)
        .catch(function () {
          showError("no " + LOCAL_PDF + ": run make in content/latex.");
        });
      return;
    }

    var form = document.getElementById("auth-form");
    var input = document.getElementById("auth-input");
    if (input) input.focus();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var password = (input.value || "").trim();
      if (!password) {
        showError("enter the password");
        return;
      }
      showError(" ");
      setBusy(true);
      loadEncrypted()
        .then(function (payload) {
          return decryptPayload(payload, password);
        })
        .then(mount)
        .catch(function (err) {
          setBusy(false);
          var msg = String(err && err.message);
          showError(
            msg.indexOf("payload") !== -1
              ? "content unavailable: payload.enc.json missing or out of date"
              : "wrong password"
          );
          input.focus();
          input.select();
        });
    });
  });
})();
