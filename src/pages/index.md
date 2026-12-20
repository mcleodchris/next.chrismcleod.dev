---
permalink: /index.html
title: 'I Build Things'
description: 'Chris McLeod is a software developer with over 20 years of experience. Sometimes he writes about it.'
layout: 'home'
blog:
  title: 'Blog'
  intro: 'Most recent posts:'
hcard: true
preloads:
  as: image
  type: image/avif
  imagesrcset: >-
    /assets/images/portrait-320.avif 320w,
    /assets/images/portrait-570.avif 570w,
    /assets/images/portrait-650.avif 650w,
    /assets/images/portrait-820.avif 820w,
    /assets/images/portrait-960.avif 960w,
    /assets/images/portrait-1200.avif 1200w
  imagesizes: '(min-width: 55rem) 22rem, (min-width: 39rem) calc(45vw - 2.5rem), calc(95vw - 3.25rem)'
---

<div class="grid--image-text">
    <figure>
      <picture>
        <source type="{{ preloads.type }}" srcset="{{ preloads.imagesrcset }}" sizes="{{ preloads.imagesizes }}">
        <img class="rounded-full u-photo" src="/assets/images/portrait-650.jpeg" width="650" height="650" fetchpriority="high" alt="a computer-generated illustration of Chris McLeod">
      </picture>
    </figure>
    <p class="p-note text">I’m a software developer with over 20 years of work experience, but I’ve been experimenting with technology and programming since I received my very first Commodore 64 in 1989. I’ve done everything from front-line IT support in small companies, through to leading development teams on key projects for industry and government.</p>
    <p class="text offset">You can find out a bit more on the <a href="/about/">/about</a> page.</p>
</div>
