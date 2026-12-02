import { createTheme } from "@mui/material/styles";

/**
 * Inboxy brand (same tokens as the marketing site, src/components/marketing/site/inboxy-site.css):
 * blue #2340ff · yellow #ffd43b · ink #0e0e10 · paper #f2efea · blue-night #0b0f2e · coral #ff5b3a
 *
 * - primary   = blue (everyday actions, links, focus)
 * - secondary = yellow with ink text (main call-to-action, like the site's "sticker" buttons)
 * - pill buttons, paper background, soft card shadows, Bricolage for headings
 */
export const BRAND = {
  blue: "#2340ff",
  blueNight: "#0b0f2e",
  yellow: "#ffd43b",
  coral: "#ff5b3a",
  ink: "#0e0e10",
  paper: "#f2efea",
} as const;

const headingFont = "var(--font-bricolage), var(--font-geist-sans), sans-serif";
const stickerShadow = `0 4px 0 ${BRAND.ink}`;

export const muiTheme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: BRAND.blue, contrastText: "#ffffff" },
        secondary: { main: BRAND.yellow, contrastText: BRAND.ink },
        error: { main: "#c8281c" },
        success: { main: "#0b6e4f" },
        warning: { main: "#9a6400" },
        info: { main: BRAND.blue },
        background: { default: BRAND.paper, paper: "#ffffff" },
        text: { primary: BRAND.ink, secondary: "#55524c" },
        divider: "#ddd8cf",
      },
    },
    dark: {
      palette: {
        primary: { main: "#8c9bff", contrastText: BRAND.ink },
        secondary: { main: BRAND.yellow, contrastText: BRAND.ink },
        error: { main: "#ff7a6b" },
        success: { main: "#3ddc97" },
        warning: { main: "#ffb547" },
        info: { main: "#8c9bff" },
        background: { default: BRAND.ink, paper: "#18181b" },
        text: { primary: BRAND.paper, secondary: "#a3a09a" },
        divider: "#2a2a2e",
      },
    },
  },
  breakpoints: { values: { xs: 0, sm: 640, md: 768, lg: 1024, xl: 1280 } },
  shape: { borderRadius: 14 },
  typography: {
    fontFamily: "var(--font-geist-sans), system-ui, sans-serif",
    h1: { fontFamily: headingFont, fontWeight: 800 },
    h2: { fontFamily: headingFont, fontWeight: 800 },
    h3: { fontFamily: headingFont, fontWeight: 700 },
    h4: { fontFamily: headingFont, fontWeight: 700 },
    h5: { fontFamily: headingFont, fontWeight: 700 },
    h6: { fontFamily: headingFont, fontWeight: 700 },
    button: { textTransform: "none", fontWeight: 600 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 999,
          paddingInline: 18,
          transition: "transform .2s ease, box-shadow .2s ease, background-color .2s",
          "&:hover": { transform: "translateY(-1px)" },
        },
        sizeSmall: { paddingInline: 12 },
        sizeLarge: { paddingInline: 26, fontSize: 16 },
        outlined: { borderWidth: 1.5, "&:hover": { borderWidth: 1.5 } },
      },
      variants: [
        {
          // Yellow "sticker" button, as on the site (btn--yellow).
          props: { variant: "contained", color: "secondary" },
          style: {
            border: `2px solid ${BRAND.ink}`,
            boxShadow: stickerShadow,
            "&:hover": { boxShadow: `0 6px 0 ${BRAND.ink}`, backgroundColor: BRAND.yellow },
            "&:active": { transform: "translateY(2px)", boxShadow: `0 2px 0 ${BRAND.ink}` },
            "&.Mui-disabled": { borderColor: "transparent", boxShadow: "none" },
          },
        },
      ],
    },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 12 } } },
    MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: { rounded: { borderRadius: 18 } },
    },
    MuiCard: { styleOverrides: { root: { borderRadius: 18 } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 24 } } },
    MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 12 } } },
    MuiToggleButton: { styleOverrides: { root: { textTransform: "none", fontWeight: 600 } } },
    MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 600 } } },
    MuiTabs: { styleOverrides: { indicator: { height: 3, borderRadius: 3 } } },
    MuiAlert: { styleOverrides: { root: { borderRadius: 14 } } },
  },
});
