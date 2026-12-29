import { createContext } from 'react';

/** True when a dashboard page is rendered inside another page, so it must not draw the dashboard chrome again. */
export const EmbeddedLayoutContext = createContext(false);
