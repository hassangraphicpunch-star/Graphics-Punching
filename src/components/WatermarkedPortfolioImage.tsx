import React, { useState, useEffect, useRef, forwardRef } from 'react';
import { useWebsiteSettings } from '../context/AdminSettingsContext';
import { 
  getWatermarkedImageUrl, 
  getCachedWatermarkedUrl, 
  downloadWatermarkedImage 
} from '../utils/watermark';
import { resolvePortfolioImageUrl, getFallbackPortfolioImage } from '../utils/imageResolver';

export interface WatermarkedPortfolioImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  title?: string;
  className?: string;
  style?: React.CSSProperties;
  loading?: 'lazy' | 'eager';
  showOverlayBadge?: boolean;
}

/**
 * WatermarkedPortfolioImage ensures that:
 * 1. The image rendered in the DOM has the official watermark permanently stamped into its pixels.
 * 2. When a user right-clicks and chooses "Save Image As...", the saved file includes the watermark.
 * 3. Dragging, copying, or saving the image preserves the watermarked version.
 * 4. Automatic fallback handling ensures images always render even with relative or legacy paths.
 */
export const WatermarkedPortfolioImage = forwardRef<HTMLImageElement, WatermarkedPortfolioImageProps>(
  (
    {
      src,
      alt,
      title,
      className = '',
      style,
      loading = 'lazy',
      showOverlayBadge = false,
      ...rest
    },
    ref
  ) => {
    const { settings } = useWebsiteSettings();
    const watermarkConfig = settings.watermark;

    // Resolve image URL through master resolver to handle any path format
    const resolvedSrc = resolvePortfolioImageUrl(src);

    const watermarkOptions = {
      watermarkText: watermarkConfig?.text || 'GRAPHICS PUNCHING • PROOF',
      opacity: watermarkConfig?.opacity || 0.28,
      placement: (watermarkConfig?.placement || 'diagonal') as 'diagonal' | 'center' | 'bottom-right' | 'tile',
      color: watermarkConfig?.color || '#FFFFFF',
      subtext: 'SCREEN PRINTING • EMBROIDERY • VECTOR ARTWORK',
      websiteUrl: 'WWW.GRAPHICSPUNCHING.COM',
    };

    // Synchronously check if the watermarked version is already in memory cache
    const initialCached = getCachedWatermarkedUrl(resolvedSrc, watermarkOptions);
    const shouldDeferLoad = loading === 'lazy' && !initialCached;

    const TRANSPARENT_PIXEL =
      'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

    const imgElRef = useRef<HTMLImageElement | null>(null);
    const [isInView, setIsInView] = useState<boolean>(!shouldDeferLoad);
    const [watermarkedSrc, setWatermarkedSrc] = useState<string>(
      initialCached || (shouldDeferLoad ? TRANSPARENT_PIXEL : resolvedSrc)
    );
    const [isWatermarking, setIsWatermarking] = useState<boolean>(!initialCached);
    const [hasError, setHasError] = useState<boolean>(false);
    const isMountedRef = useRef<boolean>(true);
    const retryCountRef = useRef<number>(0);

    const setRefs = (node: HTMLImageElement | null) => {
      imgElRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        (ref as React.MutableRefObject<HTMLImageElement | null>).current = node;
      }
    };

    useEffect(() => {
      if (isInView) return;
      const el = imgElRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        setIsInView(true);
        return;
      }

      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setIsInView(true);
            observer.disconnect();
          }
        },
        { rootMargin: '250px' }
      );

      observer.observe(el);
      return () => observer.disconnect();
    }, [isInView]);

    useEffect(() => {
      isMountedRef.current = true;
      retryCountRef.current = 0;
      setHasError(false);

      if (!isInView) {
        return;
      }

      if (watermarkConfig?.enabled === false) {
        setWatermarkedSrc(resolvedSrc);
        setIsWatermarking(false);
        return;
      }

      const cached = getCachedWatermarkedUrl(resolvedSrc, watermarkOptions);
      if (cached) {
        setWatermarkedSrc(cached);
        setIsWatermarking(false);
        return;
      }

      let isCancelled = false;
      setIsWatermarking(true);

      getWatermarkedImageUrl(resolvedSrc, watermarkOptions)
        .then((url) => {
          if (!isCancelled && isMountedRef.current) {
            setWatermarkedSrc(url);
            setIsWatermarking(false);
          }
        })
        .catch((err) => {
          console.warn('Watermark generation fell back to resolved source:', err);
          if (!isCancelled && isMountedRef.current) {
            setWatermarkedSrc(resolvedSrc);
            setIsWatermarking(false);
          }
        });

      return () => {
        isCancelled = true;
        isMountedRef.current = false;
      };
    }, [isInView, resolvedSrc, watermarkConfig?.text, watermarkConfig?.opacity, watermarkConfig?.enabled, watermarkConfig?.placement]);

    const handleContextMenu = (e: React.MouseEvent<HTMLImageElement>) => {
      // If watermarking hasn't finished baking into the src data URL yet,
      // prevent the browser from saving the raw original file and immediately trigger the watermarked download!
      if (isWatermarking || watermarkedSrc === resolvedSrc || watermarkedSrc === TRANSPARENT_PIXEL) {
        e.preventDefault();
        downloadWatermarkedImage(resolvedSrc, title || alt, watermarkConfig?.text, watermarkOptions);
      }
    };

    const handleImageError = () => {
      if (retryCountRef.current === 0) {
        retryCountRef.current++;
        if (watermarkedSrc !== resolvedSrc) {
          setWatermarkedSrc(resolvedSrc);
          return;
        }
      } else if (retryCountRef.current === 1) {
        retryCountRef.current++;
        setWatermarkedSrc(getFallbackPortfolioImage());
        return;
      }
      setHasError(true);
    };

    return (
      <img
        ref={setRefs}
        src={watermarkedSrc}
        alt={alt}
        title={title || alt}
        referrerPolicy="no-referrer"
        loading={loading}
        decoding="async"
        onContextMenu={handleContextMenu}
        onError={handleImageError}
        className={className}
        style={style}
        {...rest}
      />
    );
  }
);

WatermarkedPortfolioImage.displayName = 'WatermarkedPortfolioImage';
