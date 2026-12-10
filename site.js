      const menuToggle = document.querySelector(".menu-toggle");
      const primaryNav = document.querySelector(".primary-nav");
      const navLinks = document.querySelectorAll(".primary-nav a");
      const heroVideo = document.querySelector(".hero-video");
      const connection = navigator.connection;
      const isDataConstrained =
        connection?.saveData || ["slow-2g", "2g"].includes(connection?.effectiveType);

      if (heroVideo && !isDataConstrained && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        heroVideo.play().catch((error) => {
          heroVideo.pause();
          if (error?.name !== "AbortError" && error?.name !== "NotAllowedError") {
            console.error("The homepage background video could not play:", error);
          }
        });
      }

      function setMenuOpen(isOpen) {
        if (!menuToggle || !primaryNav) return;
        menuToggle.setAttribute("aria-expanded", String(isOpen));
        menuToggle.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
        primaryNav.classList.toggle("is-open", isOpen);
        document.body.classList.toggle("menu-open", isOpen);
      }

      if (menuToggle && primaryNav) {
        menuToggle.addEventListener("click", () => {
          setMenuOpen(menuToggle.getAttribute("aria-expanded") !== "true");
        });

        navLinks.forEach((link) => {
          link.addEventListener("click", () => setMenuOpen(false));
        });
      }

      const arrival = document.querySelector("#arrival");
      const departure = document.querySelector("#departure");
      const today = new Date();
      const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60_000)
        .toISOString()
        .slice(0, 10);

      if (arrival && departure) {
        arrival.min = localDate;
        departure.min = localDate;

        arrival.addEventListener("change", () => {
          departure.min = arrival.value || localDate;
          if (departure.value && departure.value <= arrival.value) {
            departure.value = "";
          }
        });
      }

      const bookingForm = document.querySelector("#booking-form");
      const accommodationSelect = bookingForm?.querySelector('[name="accommodation"]');
      const requestedAccommodation = new URLSearchParams(window.location.search).get("accommodation");
      if (
        accommodationSelect &&
        requestedAccommodation &&
        [...accommodationSelect.options].some((option) => option.value === requestedAccommodation)
      ) {
        accommodationSelect.value = requestedAccommodation;
      }

      bookingForm?.addEventListener("submit", (event) => {
        event.preventDefault();
        if (arrival && departure && (!arrival.value || !departure.value || departure.value <= arrival.value)) {
          departure.setCustomValidity("Please choose a departure date after your arrival.");
          departure.reportValidity();
          departure.addEventListener("input", () => departure.setCustomValidity(""), { once: true });
          return;
        }

        const fields = [...new FormData(bookingForm).entries()];
        const details = fields.map(([name, value]) => `${name}: ${value}`).join("\n");
        const subject = encodeURIComponent("A stay at Hajison's Nyanja Breeze Lodge");
        const body = encodeURIComponent(
          `Hello Hajison team,\n\nI'd love to enquire about a stay.\n${details}\n\nPlease let me know about availability and rates.\n\nThank you!`,
        );
        window.location.href = `mailto:hello@hajisonlodge.com?subject=${subject}&body=${body}`;
      });

      const contactForm = document.querySelector("#contact-form");
      contactForm?.addEventListener("submit", (event) => {
        event.preventDefault();
        const fields = new FormData(contactForm);
        const subject = encodeURIComponent(`Website contact: ${fields.get("subject")}`);
        const body = encodeURIComponent(
          `Hello Hajison management,\n\n${fields.get("message")}\n\nName: ${fields.get("name")}\nEmail: ${fields.get("email")}\nPhone: ${fields.get("phone") || "Not provided"}`,
        );
        window.location.href = `mailto:hello@hajisonlodge.com?subject=${subject}&body=${body}`;
      });

      const year = document.querySelector("#year");
      if (year) year.textContent = new Date().getFullYear();

      if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(
          (entries, currentObserver) => {
            entries.forEach((entry) => {
              if (entry.isIntersecting) {
                entry.target.classList.add("is-visible");
                currentObserver.unobserve(entry.target);
              }
            });
          },
          { threshold: 0.12 },
        );

        document.querySelectorAll(".reveal").forEach((element) => observer.observe(element));
      } else {
        document.querySelectorAll(".reveal").forEach((element) => element.classList.add("is-visible"));
      }
