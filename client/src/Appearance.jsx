import { useEffect, useState } from 'react';

export default function Appearance() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark');

  useEffect(() => {
    function sync(event) {
      if (event.key !== 'opn-theme' && event.key !== null) return;
      const next = event.newValue === 'light' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      setTheme(next);
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function choose(event) {
    const next = event.target.value;
    document.documentElement.dataset.theme = next;
    setTheme(next);
    try {
      localStorage.setItem('opn-theme', next);
    } catch { /* The selection still applies for this session. */ }
  }

  return (
    <label className="appearance">
      Appearance
      <select value={theme} onChange={choose}>
        <option value="dark">Dark</option>
        <option value="light">Light</option>
      </select>
    </label>
  );
}
