// src/components/portal/VisitPanel.tsx
import { pt } from '@/lib/portalI18n';

/** Original line drawing: a technician arriving at the customer's door. */
function VisitDrawing() {
  return (
    <svg viewBox="0 0 520 440" className="h-auto w-full max-w-xl" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* house */}
      <path d="M52 214 C92 178 130 140 172 108 C214 139 252 176 294 210" />
      <path d="M76 204 C73 262 77 318 74 370 M268 202 C272 258 267 316 271 369" />
      <path d="M238 160 L239 118 L263 119 L262 182" />
      <path d="M142 369 C140 330 141 290 143 270 C162 262 190 263 206 269 C208 300 207 335 208 369" />
      <circle cx="193" cy="322" r="3" />
      <path d="M96 244 L127 243 L128 277 L97 278 Z M112 244 L112 277 M97 261 L127 260 M221 243 L251 244 L250 277 L220 276 Z M236 244 L235 277" />
      {/* technician */}
      <path d="M338 252 C340 232 368 231 369 253 C370 278 337 279 338 252 M335 245 C344 226 366 226 375 243 L389 246" />
      <path d="M346 275 C332 292 330 318 332 338 L372 339 C374 312 370 288 359 275" />
      <path d="M340 338 L332 370 M364 339 L373 370 M339 292 C322 303 308 300 297 289 M368 294 C384 306 388 318 387 330" />
      <path d="M372 331 L404 330 L405 354 L373 355 Z M381 330 C381 320 395 320 395 330" />
      {/* van */}
      <path d="M418 364 L417 300 C432 297 455 298 466 299 L492 327 L494 363 L482 364 M454 365 L440 364 M462 308 L463 326 L483 326" />
      <circle cx="430" cy="368" r="11" /><circle cx="469" cy="368" r="11" />
      {/* roof shingles, door step, path */}
      <path d="M122 176 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 M142 154 q10 9 20 0 q10 9 20 0 M104 198 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 M133 370 L218 370 M150 384 h22 M186 398 h30" strokeWidth="2.5" />
      {/* tree, shrubs, ladder on the van */}
      <path d="M36 373 L38 300 M38 330 L24 312 M38 318 L52 302 M38 301 C4 300 6 258 26 254 C22 222 66 222 62 254 C82 264 72 302 38 301 M82 372 C80 356 96 352 101 362 C106 348 126 354 124 372 M420 288 L478 288 M421 278 L479 278 M432 278 v10 M448 278 v10 M464 278 v10" />
      {/* ground, sun, signal */}
      <path d="M24 373 C130 366 230 377 330 372 C400 369 450 383 500 378 M120 398 C170 393 214 400 250 396" />
      <path d="M400 92 C402 62 448 62 448 93 C448 125 399 124 400 92 M424 42 L424 26 M462 58 L475 46 M474 94 L492 95 M386 58 L374 45" />
      <path d="M288 92 C300 82 316 82 328 91 M296 108 C303 102 312 102 320 108" />
    </svg>
  );
}

export function VisitPanel() {
  return (
    <figure className="flex min-h-96 flex-col items-center justify-center gap-6 rounded-3xl bg-accent-fill p-6 text-on-accent sm:p-10">
      <VisitDrawing />
      <div className="w-full max-w-md rounded-2xl bg-bg-secondary p-5 text-text-primary shadow-card">
        <div className="flex items-baseline justify-between gap-4">
          <p className="font-display text-lg">{pt('Your technician is on the way')}</p>
        </div>
        <div aria-hidden="true" className="mt-4 grid grid-cols-4 gap-1.5">
          {[0, 1, 2, 3].map((i) => <span key={i} className={`h-1.5 rounded-full ${i < 3 ? 'bg-accent-fill' : 'bg-bg-tertiary'}`} />)}
        </div>
        <p className="mt-3 text-sm text-text-secondary">{pt('Booked, assigned, on the way')}</p>
      </div>
      <figcaption className="text-sm">{pt('Sample screen. Yours shows your own details.')}</figcaption>
    </figure>
  );
}
