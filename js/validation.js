// Admin form validation
document.addEventListener("DOMContentLoaded", function () {
  "use strict";

  const apiBase = window.API_BASE || "http://localhost:5000/api";
  const forms = document.querySelectorAll(".needs-validation");

  // Attach submit handlers
  Array.from(forms).forEach(form => {
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      event.stopPropagation();

      // Stop invalid forms
      if (!form.checkValidity()) {
        form.classList.add("was-validated");
        return;
      }

      form.classList.add("was-validated");

      // Handle admin login
      if (form.id === "adminLoginForm") {
        const email = form.querySelector("#adminEmail").value;
        const password = form.querySelector("#adminPassword").value;
        const accessCode = form.querySelector("#adminCode").value;

        try {
// Send admin credentials
          const res = await fetch(`${apiBase}/admin/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password, accessCode })
          });

          const data = await res.json();

          if (res.ok && data.token) {
            localStorage.setItem("token", data.token);
            alert("Admin login successful.");
            window.location.href = "index.html#!/career-development";
          } else {
            alert(data.error || "Admin login failed");
          }
        } catch (err) {
          console.error(err);
          alert("Server error during admin login");
        }
      }
    }, false);
  });
});
