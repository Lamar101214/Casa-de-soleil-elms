const paths = {
  bell: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5z M10 20a2 2 0 0 0 4 0',
  studentCap: 'M2 9l10-5 10 5-10 5z M6 11v5c4 3 8 3 12 0v-5 M22 9v6',
  portalShield: 'M12 2l8 4v6c0 4-3 7-8 10-5-3-8-6-8-10V6z M8.5 11.5l2.5 2.5 4.5-5',
  dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  users:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  teachers: 'M4 4h16v12H4z M8 21l4-5 4 5 M8 8h8 M8 12h4',
  classes: 'M3 21h18 M5 21V7l7-4 7 4v14 M9 21v-6h6v6 M9 9h.01 M15 9h.01',
  modules: 'M12 6c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1z M12 6v15',
  assignments: 'M9 4H5v17h14V4h-4 M9 2h6v4H9z M8 11h8 M8 15h5',
  grades: 'M4 20h16 M7 16v-5 M12 16V4 M17 16V8',
  messages: 'M21 11a8 8 0 0 1-8 8H7l-5 3 2-7a8 8 0 1 1 17-4z M8 10h8 M8 14h5',
  announcements: 'M3 10v4h4l11 5V5L7 10z M7 14l2 7h4 M21 9v6',
  calendar: 'M4 5h16v16H4z M8 2v6 M16 2v6 M4 10h16 M8 14h2 M14 14h2',
  reports: 'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h5',
  settings:
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',
  audit: 'M3 12a9 9 0 1 0 3-7 M3 3v5h5 M12 7v5l3 2',
  search: 'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1 1 M18 18l1 1 M5 19l1-1 M18 6l1-1',
  help: 'M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3 M12 17h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  check: 'M5 12l4 4L19 6',
  clock: 'M12 7v5l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5',
  profile: 'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2 M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  logout: 'M9 3H4v18h5 M9 12h12 M17 8l4 4-4 4',
};

// Fall back to the modules icon if an unknown icon name is requested
export const icon = (name, cls = '') =>
  `<svg class="ui-icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.modules}"/></svg>`;