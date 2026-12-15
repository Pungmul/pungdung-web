import * as React from "react";

import { THUNDER_ICON_PATH } from "@pungdung/design-tokens";

import { IconProps } from "../../types/type";

function ThunderIconFilled({
  title,
  titleId,
  ...props
}: IconProps, svgRef: React.Ref<SVGSVGElement>) {
  return /*#__PURE__*/React.createElement("svg", Object.assign({
    width: "32",
    height: "32",
    viewBox: "0 0 32 32",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    ref: svgRef,
    "aria-labelledby": titleId
  }, props), title ? /*#__PURE__*/React.createElement("title", {
    id: titleId
  }, title) : null, /*#__PURE__*/React.createElement("path", {
    d: THUNDER_ICON_PATH,
    fill: "currentColor",
    stroke: "currentColor",
    strokeWidth: "2.5"
  }));
}

const ForwardRef = /*#__PURE__*/ React.forwardRef<SVGSVGElement, IconProps>(ThunderIconFilled);
export default React.memo(ForwardRef);
