import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider } from 'next-themes';
import { nextTheme, ThemeToggle } from './theme-toggle';

function renderToggle() {
  return render(
    <ThemeProvider attribute="data-theme" defaultTheme="system" storageKey="boleteria:theme">
      <ThemeToggle />
    </ThemeProvider>,
  );
}

describe('nextTheme', () => {
  it('cycles Sistema, Claro, Oscuro', () => {
    expect(nextTheme(undefined)).toBe('light');
    expect(nextTheme('system')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');
  });
});

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('switches the theme on <html> and remembers it', async () => {
    renderToggle();
    await userEvent.click(screen.getByRole('button', { name: 'Tema: Sistema. Cambiar a Claro' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');

    await userEvent.click(screen.getByRole('button', { name: 'Tema: Claro. Cambiar a Oscuro' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('boleteria:theme')).toBe('dark');

    expect(screen.getByRole('button', { name: 'Tema: Oscuro. Cambiar a Sistema' })).toBeVisible();
  });
});
