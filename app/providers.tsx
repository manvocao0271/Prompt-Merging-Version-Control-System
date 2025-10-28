"use client";
import React from 'react';
import { ThemeProvider, createTheme, CssBaseline } from '@mui/material';

const theme = createTheme({
  palette: {
    primary: { main: '#C9A44B', contrastText: '#141A20' }, // brass
    secondary: { main: '#0F4C5A', contrastText: '#E7EEF2' }, // deep-teal
    error: { main: '#E9743C' }, // ember
    background: {
      default: '#E7EEF2',
      paper: '#F3F6F7',
    },
    text: {
      primary: '#141A20',
      secondary: '#27323B',
    },
  },
  shape: { borderRadius: 16 },
  typography: {
    fontFamily: 'Inter, Source Sans 3, system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif',
    h6: { fontFamily: 'Cinzel Decorative, UnifrakturCook, Georgia, Times New Roman, serif' },
  },
  components: {
    MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { borderRadius: 16 } } },
    MuiButton: { styleOverrides: { root: { textTransform: 'none', fontWeight: 600 } } },
  },
});

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}

