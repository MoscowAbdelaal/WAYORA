# PDF font assets

Noto Sans Regular and Noto Sans Arabic Regular are bundled solely for itinerary PDF text rendering. Both are distributed under the SIL Open Font License 1.1 in OFL.txt. These unmodified files were retrieved from the Noto fonts repository on 2026-11-20:

- https://github.com/notofonts/noto-fonts/blob/main/hinted/ttf/NotoSans/NotoSans-Regular.ttf
- https://github.com/notofonts/noto-fonts/blob/main/hinted/ttf/NotoSansArabic/NotoSansArabic-Regular.ttf
- https://github.com/notofonts/noto-fonts/blob/main/LICENSE

The Nest asset configuration copies this directory into dist. Fonts cover the supported Latin/Arabic repertoire; unsupported code points are escaped visibly in the PDF rather than silently discarded.
