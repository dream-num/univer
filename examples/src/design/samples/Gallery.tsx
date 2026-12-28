import { Button, Gallery } from '@univerjs/design';
import { useState } from 'react';

const images = [
    ['#B8DEF5', '#FFF6BA', '#277FA3', '#18375D'],
    ['#F8C8A8', '#FFF0BD', '#C16B62', '#603351'],
    ['#BCE3CC', '#FFF6DB', '#4D957F', '#123F49'],
].map(([sky, sun, hills, land], index) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" width="600" height="400">
        <rect width="600" height="400" fill="${sky}"/>
        <circle cx="${165 + index * 130}" cy="${120 + index * 35}" r="72" fill="${sun}"/>
        <path d="M0 255 125 150 300 245 445 110 600 260V400H0Z" fill="${hills}"/>
        <path d="M0 260Q160 200 300 300T600 265V400H0Z" fill="${land}"/>
    </svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
});

export function GalleryDemo({ single }: { single: boolean }) {
    const [open, setOpen] = useState(false);
    const slides = single ? images.slice(0, 1) : images;
    return (
        <div className="univer-grid univer-justify-items-center univer-gap-4">
            <div className="univer-flex univer-gap-2">
                {slides.map((src) => <img className="univer-w-20 univer-rounded" key={src} src={src} alt="" />)}
            </div>
            <Button onClick={() => setOpen(true)}>Open gallery</Button>
            <Gallery open={open} onOpenChange={setOpen} images={slides} />
        </div>
    );
}
