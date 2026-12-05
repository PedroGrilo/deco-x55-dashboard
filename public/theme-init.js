// Applies the saved theme and language before first paint (kept external so the CSP can forbid inline scripts).
try {
  var t = localStorage.getItem("theme")
  if (t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)) {
    document.documentElement.classList.add("dark")
  }
  var l = localStorage.getItem("lang") || (/^pt/i.test(navigator.language) ? "pt" : "en")
  document.documentElement.lang = l === "pt" ? "pt-PT" : "en"
} catch (e) {}
