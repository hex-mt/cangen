/** Light and dark themes. Follows the system until the user chooses. */
const KEY = 'theme';

const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const write = (value: string) => { try { localStorage.setItem(KEY, value); } catch { /* private mode */ } };

export function setUpTheme(button: HTMLElement) {
  const root = document.documentElement;
  const saved = read();
  if (saved) root.dataset.theme = saved;

  button.addEventListener('click', () => {
    const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = root.dataset.theme ? root.dataset.theme === 'dark' : systemDark;
    root.dataset.theme = isDark ? 'light' : 'dark';
    write(root.dataset.theme);
  });
}
