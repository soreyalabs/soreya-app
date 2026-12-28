/** The SOREYA mark: the same two paths as public/brand/soreya-mark.svg, inline so each ribbon can move on its own. */
export function LogoMark() {
  return (
    <svg className="mark" viewBox="0 0 265 215" aria-hidden focusable="false">
      <path d="M264.48 0.71L246.45 39.02C240.64 51.38 229 57.28 219.2 57.28L158.25 57.28C151.03 57.28 143.58 60.99 140.27 68.84L128.3 97.2C123.84 107.78 115.37 114.06 104.34 114.06L42.13 114.06L61.12 77.59C68.34 63.72 80.04 59.13 90.32 59.13L130 59.13C134.99 59.13 142.67 55.86 146.2 49.2L163.1 17.3C169.47 5.27 180.93 0.71 188.48 0.71Z" />
      <path d="M233.57 99.95L215.65 136.36C209.81 148.23 199.47 155.51 186.33 155.51L127.97 155.51C119.92 155.51 112.82 159.53 109.3 166.85L95.76 195.05C89.15 208.82 79.71 212.12 69.73 212.12L0.41 212.12L19.88 174.79C27.3 160.57 40.05 156.98 47.44 156.98L97.68 156.98C105.81 156.98 113.5 151.77 116.47 144.71L129.01 114.83C131.52 108.85 138.63 99.95 151.98 99.95Z" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <LogoMark />
      <span className="wordmark__t">SOREYA</span>
    </span>
  );
}
