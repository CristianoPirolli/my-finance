const icon = (path: string) => () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);
export const MonthIcon = icon("M5 5h14v15H5zM5 10h14M9 3v4M15 3v4");
export const PanelIcon = icon("M4 20h16M7 16v-5M12 16V6M17 16v-8");
export const CartIcon = icon("M3 4h2l2.4 11h10.4L20 7H6M9 20h.01M17 20h.01");
export const BillsIcon = icon("M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6");
export const PeopleIcon = icon("M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 0 1 0 7M19 15c2 1 3 3 3 6");
export const CheckIcon = icon("M5 12.5l4.5 4.5L19 7.5");
export const CloseIcon = icon("M6 6l12 12M18 6L6 18");
export const PrevIcon = icon("M15 5l-7 7 7 7");
export const NextIcon = icon("M9 5l7 7-7 7");
export const SendIcon = icon("M12 20V5M5 12l7-7 7 7");
