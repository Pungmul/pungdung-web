import * as React from "react";

import { BOARD_ICON } from "@pungdung/design-tokens";

import { IconProps } from "../../types/type";

function BoardIconFilled({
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
  }, title) : null, /*#__PURE__*/React.createElement("rect", {
    ...BOARD_ICON.back,
    className: "fill-current stroke-current"
  }), /*#__PURE__*/React.createElement("rect", {
    ...BOARD_ICON.gap,
    className: "fill-background stroke-background"
  }), /*#__PURE__*/React.createElement("rect", {
    ...BOARD_ICON.front,
    className: "fill-current stroke-current"
  }), /*#__PURE__*/React.createElement("path", {
    d: BOARD_ICON.lines[0],
    strokeWidth: "2",
    strokeLinecap: "round",
    className: "stroke-background"
  }), /*#__PURE__*/React.createElement("path", {
    d: BOARD_ICON.lines[1],
    strokeWidth: "2",
    strokeLinecap: "round",
    className: "stroke-background"
  }), /*#__PURE__*/React.createElement("path", {
    d: BOARD_ICON.lines[2],
    strokeWidth: "2",
    strokeLinecap: "round",
    className: "stroke-background"
  }));
}

const ForwardRef = /*#__PURE__*/ React.forwardRef<SVGSVGElement, IconProps>(BoardIconFilled);
export default React.memo(ForwardRef);
