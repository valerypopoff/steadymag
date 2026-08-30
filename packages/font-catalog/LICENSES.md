# Bundled font catalogue licenses

SteadyMag serves the following files from its own App origin. The files are
installed from the locked Fontsource packages during the Docker build; neither
Studio nor the public Viewer requests a third-party font host at runtime.

| Font | Provider | License | License source |
| --- | --- | --- | --- |
| Playfair Display | Google Fonts / Fontsource | SIL Open Font License 1.1 | https://scripts.sil.org/OFL |
| Space Grotesk | Google Fonts / Fontsource | SIL Open Font License 1.1 | https://scripts.sil.org/OFL |
| IBM Plex Mono | Google Fonts / Fontsource | SIL Open Font License 1.1 | https://scripts.sil.org/OFL |
| Roboto | Google Fonts / Fontsource | SIL Open Font License 1.1 | https://scripts.sil.org/OFL |
| Open Sans | Google Fonts / Fontsource | SIL Open Font License 1.1 | https://scripts.sil.org/OFL |
| Montserrat | Google Fonts / Fontsource | SIL Open Font License 1.1 | https://scripts.sil.org/OFL |
| Noto Sans | Google Fonts / Fontsource | SIL Open Font License 1.1 | https://scripts.sil.org/OFL |
| Raleway | Google Fonts / Fontsource | SIL Open Font License 1.1 | https://scripts.sil.org/OFL |
| Poppins | Google Fonts / Fontsource | SIL Open Font License 1.1 | https://scripts.sil.org/OFL |
| Lato | Google Fonts / Fontsource | SIL Open Font License 1.1 | https://scripts.sil.org/OFL |

The catalogue is intentionally reviewed and finite. Adding a family requires recording its
provider, license, hash, supported weights, and local package asset in
`src/index.ts`; it must never add a visitor-facing remote font URL.
