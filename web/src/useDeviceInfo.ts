import { useEffect, useState } from 'react';

export type DeviceType = 'mobile' | 'desktop';

export type DeviceInfo = {
  deviceType: DeviceType;
  isMobile: boolean;
  viewportWidth: number;
  viewportHeight: number;
};

const MOBILE_BREAKPOINT = 768;

const readViewport = () => {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 800 };
  }

  return { width: window.innerWidth, height: window.innerHeight };
};

export const useDeviceInfo = (): DeviceInfo => {
  const initial = readViewport();

  const [viewport, setViewport] = useState({
    width: initial.width,
    height: initial.height,
  });

  useEffect(() => {
    const onResize = () => {
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isMobile = viewport.width < MOBILE_BREAKPOINT;

  return {
    deviceType: isMobile ? 'mobile' : 'desktop',
    isMobile,
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
  };
};
