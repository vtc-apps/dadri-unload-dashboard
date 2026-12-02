// Small polyfills so older TV / WebView browsers can run the dashboard
(function () {
  if (typeof globalThis === "undefined") { (typeof window !== "undefined" ? window : self).globalThis = (typeof window !== "undefined" ? window : self); }
  if (!Object.fromEntries) Object.fromEntries = function (it) { var o = {}; Array.from(it).forEach(function (kv) { o[kv[0]] = kv[1]; }); return o; };
  if (!Array.prototype.flat) Object.defineProperty(Array.prototype, "flat", { configurable: true, writable: true, value: function (d) { d = d === undefined ? 1 : d; return d < 1 ? this.slice() : this.reduce(function (a, v) { return a.concat(Array.isArray(v) ? v.flat(d - 1) : v); }, []); } });
  if (!Array.prototype.flatMap) Object.defineProperty(Array.prototype, "flatMap", { configurable: true, writable: true, value: function (f, t) { return this.map(f, t).flat(); } });
  if (typeof Promise !== "undefined" && !Promise.prototype.finally) Promise.prototype.finally = function (f) { return this.then(function (v) { return Promise.resolve(f()).then(function () { return v; }); }, function (e) { return Promise.resolve(f()).then(function () { throw e; }); }); };
  if (!String.prototype.replaceAll) String.prototype.replaceAll = function (a, b) { return typeof a === "string" ? this.split(a).join(b) : this.replace(a, b); };
})();
