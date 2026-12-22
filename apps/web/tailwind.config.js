/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#172033",
        muted: "#687386",
        line: "#e7eaf0",
        canvas: "#f6f7fb",
        brand: "#5146e5",
      },
      boxShadow: {
        panel: "0 8px 30px rgba(27, 38, 69, 0.05)",
      },
    },
  },
  plugins: [],
};
