import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./index.css";
import App from "./App.jsx";
import { AppDataProvider } from "./context/AppDataContext.jsx";
import { AuthProvider } from "./context/AuthProvider.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    {/* BrowserRouter lets every component inside use links and read the URL */}
    <BrowserRouter>
      {/* AppDataProvider loads the Dashboard data for the logged-in user, so it sits inside AuthProvider */}
      <AuthProvider>
        <AppDataProvider>
          <App />
        </AppDataProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
