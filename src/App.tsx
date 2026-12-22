import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { ToastProvider } from "./components/Toast";
import { DocumentationPage } from "./pages/Documentation";
import { InstallationPage } from "./pages/Installation";

/**
 * Simple interface: installation/updates/uninstall, plus documentation.
 * Everything else lives in Discord once the fork is installed.
 */
export default function App() {
  return (
    <ToastProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<InstallationPage />} />
          <Route path="/documentation" element={<DocumentationPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </ToastProvider>
  );
}
