// API environment selection
(function () {
  const hostname = window.location.hostname;
  const isLocal = !hostname || hostname === "localhost" || hostname === "127.0.0.1";
  const baseUrl = isLocal ? "http://localhost:5000/api" : "https://skillbridge-jrc3.onrender.com/api";

  // Share API URL with the app
  window.API_BASE = baseUrl;
})();
