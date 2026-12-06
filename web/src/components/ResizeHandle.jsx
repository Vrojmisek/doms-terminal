import React from 'react';
import { PanelResizeHandle } from 'react-resizable-panels';

export function ResizeHandle({ direction = 'horizontal' }) {
  return <PanelResizeHandle className={`resize-handle ${direction}`} />;
}
