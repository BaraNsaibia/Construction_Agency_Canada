import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';

/**
 * Stands inside a 3D view. A phone may take the graphics memory back while another app is in front.
 * Light and shadows that were drawn into that memory do not return by themselves, so the view is made anew.
 */
export function Restored({ renew }: { renew: () => void }) {
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => {
    canvas.addEventListener('webglcontextrestored', renew);
    return () => canvas.removeEventListener('webglcontextrestored', renew);
  }, [canvas, renew]);
  return null;
}
