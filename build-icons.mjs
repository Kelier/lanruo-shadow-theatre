import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as symbols from "@phosphor-icons/react";

/** 构建时把同一套刻线图标转为内联路径，离线页面无需 React 运行时。 */
export function iconPaths() {
  const names = {
    theater: "MaskHappy",
    book: "BookOpen",
    library: "Books",
    plus: "Plus",
    settings: "SlidersHorizontal",
    download: "DownloadSimple",
    upload: "UploadSimple",
    play: "Play",
    pause: "Pause",
    film: "FilmStrip",
    shots: "FilmSlate",
    script: "Scroll",
    cast: "MaskHappy",
    layers: "Stack",
    box: "Cube",
    orbit: "GlobeHemisphereEast",
    reset: "ArrowCounterClockwise",
    spin: "ArrowClockwise",
    key: "Key",
    close: "X",
    down: "CaretDown",
    right: "CaretRight",
    left: "CaretLeft",
    check: "Check",
    edit: "PencilSimple",
    trash: "Trash",
    sound: "SpeakerHigh",
    mute: "SpeakerSlash",
    subs: "ClosedCaptioning",
    image: "Image",
    magic: "MagicWand",
    grip: "DotsSixVertical",
    video: "VideoCamera",
    save: "FloppyDisk",
    music: "MusicNotes",
    up: "ArrowUp",
    lower: "ArrowDown",
    edition: "BookBookmark",
    folder: "FolderOpen",
    lamp: "LampPendant",
    scene: "Mountains",
    full: "CornersOut",
    stop: "Stop",
    loading: "Hourglass",
    text: "FileText",
    sun: "Sun",
    moon: "MoonStars",
    motion: "WaveSine",
    still: "PauseCircle",
    regions: "MapTrifold",
    craft: "Knife",
    puppet: "HandGrabbing",
    lens: "MagnifyingGlassPlus",
    arrow: "ArrowUpRight",
    leaf: "Leaf",
    ruler: "Ruler",
    palette: "Palette",
    join: "LinkSimple",
    needle: "PenNib",
    motionSensor: "DeviceRotate",
    eye: "Eye",
    eyeoff: "EyeSlash",
  };
  return Object.fromEntries(
    Object.entries(names).map(([key, name]) => {
      const component = symbols[name + "Icon"] ?? symbols[name];
      if (!component) throw Error("找不到图标 " + name);
      const svg = renderToStaticMarkup(
        createElement(component, { weight: "regular" }),
      );
      return [key, svg.replace(/^.*?<svg[^>]*>/s, "").replace(/<\/svg>$/, "")];
    }),
  );
}
