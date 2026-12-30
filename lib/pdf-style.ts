import { Font } from "@react-pdf/renderer";

/** The built-in hyphenation breaks words by English rules and puts a hyphen inside PO numbers, so words stay whole. */
Font.registerHyphenationCallback((word) => [word]);

/** The artwork reaches its own edges, so the box is a little wider than the logo or the first letter is cut off. */
export const LOGO_BOX = { width: 103, height: 34, objectFit: "contain", marginLeft: -2, marginRight: 8 } as const;
