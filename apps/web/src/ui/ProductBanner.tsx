import type { ReactNode } from "react";

type ProductBannerProps = {
  title: string;
  mark: ReactNode;
};

export function ProductBanner({ title, mark }: ProductBannerProps) {
  return (
    <header className="product-banner">
      <span className="product-banner-mark" aria-hidden="true">
        {mark}
      </span>
      <h1>{title}</h1>
    </header>
  );
}
