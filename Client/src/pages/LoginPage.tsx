import { useState } from "react";
import { Icon } from "../components/ui/Icon";
import { useGym } from "../context/GymContext";
import { DevicePreparation } from "../desktop/DesktopSettingsPanel";
import { errorText } from "../desktop/DesktopGymProvider";
import { version } from '../../package.json';
import armLogo from '../img/ArmLogo.png';

export function LoginPage({ onLogin }: { onLogin: () => void }) {
       const { mode, desktop } = useGym();
       const native = import.meta.env.VITE_DESKTOP_ONLY === 'true' || mode === "desktop";
       const managed = import.meta.env.VITE_WEB_LIVE === 'true' || native || mode === 'web';
       const [username, setUsername] = useState("");
       const [password, setPassword] = useState("");
       const [show, setShow] = useState(false);
       const [error, setError] = useState("");
       const [loading, setLoading] = useState(false);
       const submit = async (event: React.FormEvent) => {
              event.preventDefault();
              if (loading) return;
              setError("");
              if (managed) {
                     setLoading(true);
                     try { await desktop!.login(username, password); setPassword(""); onLogin(); }
                     catch (error) { setPassword(""); setError(errorText(error)); }
                     finally { setLoading(false); }
                     return;
              }
              if (username !== "Admin" || password !== "arm123") {
                     setError(
                            "Incorrect username or password. Please try again.",
                     );
                     return;
              }
              setLoading(true);
              setTimeout(() => {
                     sessionStorage.setItem("armstrong-demo-auth", "true");
                     onLogin();
              }, 450);
       };
       return (
              <div className="login-page">
                     <div className="login-shade" />
                     <div className="login-brand">
                            <img className="brand-mark login-logo" src={armLogo} alt="Armstrong Fitness Gym" />
                            <div>
                                   <span>ARMSTRONG</span>
                                   <b>FITNESS</b>
                            </div>
                     </div>
                     <section className="login-card">
                            <div className="login-kicker">
                                   <span />
                                   MANAGEMENT SYSTEM
                            </div>
                            <h1>Welcome back.</h1>
                            <p>
                                   Sign in to manage members, attendance and
                                   daily operations.
                            </p>
                            {managed && <p role="status">{desktop?.authStatus?.reason}</p>}
                            <form onSubmit={event => void submit(event)}>
                                   <label>
                                          <span>{managed ? "Email" : "Username"}</span>
                                          <div className="login-input">
                                                 <Icon name="users" size={17} />
                                                 <input
                                                        autoFocus
                                                        autoComplete="username"
                                                        type={managed ? "email" : "text"}
                                                        required
                                                        disabled={loading}
                                                        maxLength={254}
                                                        value={username}
                                                        onChange={(e) => {
                                                               setUsername(
                                                                      e.target
                                                                             .value,
                                                               );
                                                               setError("");
                                                        }}
                                                        placeholder={managed ? "Account email" : "Enter username"}
                                                 />
                                          </div>
                                   </label>
                                   <label>
                                          <span>Password</span>
                                          <div className="login-input">
                                                 <Icon
                                                        name="settings"
                                                        size={17}
                                                 />
                                                 <input
                                                        type={
                                                               show
                                                                      ? "text"
                                                                      : "password"
                                                        }
                                                        autoComplete="current-password"
                                                        required
                                                        disabled={loading}
                                                        maxLength={4096}
                                                        value={password}
                                                        onChange={(e) => {
                                                               setPassword(
                                                                      e.target
                                                                             .value,
                                                               );
                                                               setError("");
                                                        }}
                                                        placeholder="Enter password"
                                                 />
                                                 <button
                                                        type="button"
                                                        onClick={() =>
                                                               setShow(!show)
                                                        }
                                                 >
                                                        {show ? "Hide" : "Show"}
                                                 </button>
                                          </div>
                                   </label>
                                   {error && (
                                          <div className="login-error">
                                                 ! <span>{error}</span>
                                          </div>
                                   )}
                                   <button
                                          className="login-submit"
                                          disabled={loading || (managed && !desktop?.authStatus?.configured)}
                                   >
                                          {loading ? "Signing in…" : "Sign in"}
                                          <i>→</i>
                                   </button>
                            </form>
                            {native && desktop?.authStatus?.offlineUntil && <div className="login-security login-offline">
                                   <button type="button" className="secondary" disabled={loading} onClick={async () => {
                                          setLoading(true); setError("");
                                          try { await desktop.unlockOffline(); onLogin(); }
                                          catch (error) { setError(errorText(error)); }
                                          finally { setLoading(false); }
                                   }}>Continue offline</button>
                                   <small>Use this computer's OS account. Available until {new Date(desktop.authStatus.offlineUntil).toLocaleString()}.</small>
                            </div>}
                            <div className="login-security">
                                   <span>●</span>
                                   <div>
                                          <b>{managed ? "VERIFIED ACCOUNT ACCESS" : "OFFLINE-READY ACCESS"}</b>
                                          <small>
                                                 {mode==='web' ? "Sign in with your approved gym account. Internet access is required to load and save records." : native ? "Internet access is required for first sign-in. After verification, this computer can unlock offline for up to seven days. Signing out removes offline access." : "Your local gym data remains available securely on this device."}
                                          </small>
                                   </div>
                            </div>
                            {native && <details className="computer-registration"><summary><Icon name="settings" size={18}/><span>Computer registration<small>Setup and troubleshooting</small></span><span className="registration-chevron" aria-hidden="true">⌄</span></summary><div className="computer-registration-body"><DevicePreparation/></div></details>}
                     </section>
                     <footer className="login-footer">
                            ARMSTRONG FITNESS · MATALE <span>•</span> {mode==='web'?'WEB':'DESKTOP'}
                            MANAGEMENT v{version}
                     </footer>
              </div>
       );
}
