---
title: Privacy Policy
seo:
  title: Privacy Policy
permalink: /privacy/index.html
description: I respect the EU General Data Protection Regulation (GDPR). This policy document explains how I collect and handle any information you provide to me.
layout: page
---

I respect the EU General Data Protection Regulation (GDPR) and this policy document explains how I collect and handle any information you provide to me.

## Reading preferences

If you choose a theme or font, your browser saves that choice on your device so it’s there next time you visit. You can reset your preferences by clearing this site’s data in your browser.

## Embedded videos

On pages with YouTube videos, your browser loads the player code from jsDelivr and may request thumbnails from YouTube. Playing a video connects your browser to YouTube.

## How secure is this website?

This site uses HTTPS to encrypt the connection between your browser and the server.

{% set address = meta.address %}
{% if address.firma or address.street or address.zip or address.city or address.mobileCall or address.email %}
## Data controller

{%- if address.firma %}
{{ address.firma }}
{%- endif %}
{%- if address.street %}
{{ address.street }}
{%- endif %}
{%- if address.zip or address.city %}
{{ address.zip }}{% if address.zip and address.city %}, {% endif %}{{ address.city }}
{%- endif %}
{%- if address.mobileCall %}
Tel: <a href="tel:{{ address.mobileCall }}">{{ address.mobileDisplay or address.mobileCall }}</a>
{%- endif %}
{%- if address.email %}
Mail: <a href="mailto:{{ address.email }}">{{ address.email }}</a>

If you have any questions or doubts, please contact me by [email](mailto:{{ address.email }}).
{% endif %}
{% endif %}

## Changes to the policy

If I change the content of this policy, those changes will be effective at the time I post them here.

{% if address.email %}
## Complaints

If you have any reason to complain about the way I handle your privacy, please contact me by [email](mailto:{{ address.email }}).
{% endif %}
