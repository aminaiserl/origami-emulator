import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// waitFor default (1 s) is too tight for animation-driven UI tests on slow CI runners.
configure({ asyncUtilTimeout: 5000 });
