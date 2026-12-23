/** Public name of the product. */
export const APP_NAME = 'Ruta Nacional';

/**
 * The logo: a road shield with "RN" over a road centre line (docs/DESIGN.md §10). Plain SVG paths,
 * so the web, the icons and the ticket PDF draw the same mark without loading a font.
 */
export const LOGO = {
  /** Side of the square viewBox. */
  size: 48,
  /** Outline, drawn as a stroke. */
  shield:
    'M8 3 H40 A4 4 0 0 1 44 7 V24 C44 34.5 35.5 41.5 24 45.5 C12.5 41.5 4 34.5 4 24 V7 A4 4 0 0 1 8 3 Z',
  shieldStroke: 3,
  /** Filled with the even-odd rule (the R has a hole). */
  letters:
    'M10 9.5 H17 C20.4 9.5 22.4 11.5 22.4 14.7 C22.4 17.1 21.2 18.8 19.2 19.5 L22.9 26.5 H19 L15.7 20 H13.5 V26.5 H10 Z M13.5 12.6 V17 H16.6 C18.1 17 18.9 16.2 18.9 14.8 C18.9 13.4 18.1 12.6 16.6 12.6 Z M25.5 9.5 H29.2 L34.5 19.7 V9.5 H38 V26.5 H34.3 L29 16.3 V26.5 H25.5 Z',
  /** Dashes of the centre line, filled with the signal colour. */
  line: 'M22.4 30 H25.6 V34 H22.4 Z M22.4 36.5 H25.6 V40.5 H22.4 Z',
} as const;
