import { ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from 'three';

// Pictures fetched for textures, decoded away from the page's own work.

export async function fetched(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

/**
 * colour: it holds colours, rather than numbers. tiled: it repeats both ways and is seen from
 * afar too; otherwise it joins only left to right, as a panorama does, and is seen from close up.
 */
export async function picture(url, { colour = false, tiled = true } = {}) {
  const image = await createImageBitmap(await (await fetched(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  return Object.assign(new Texture(image), {
    colorSpace: colour ? SRGBColorSpace : NoColorSpace, flipY: false, wrapS: RepeatWrapping, wrapT: tiled ? RepeatWrapping : ClampToEdgeWrapping,
    minFilter: tiled ? LinearMipmapLinearFilter : LinearFilter, generateMipmaps: tiled, anisotropy: tiled ? 8 : 1, needsUpdate: true,
  });
}
