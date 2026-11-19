"use client";
import React from "react";

const DateItem = ({ date, onClick }: { date: string; onClick?: () => void }) => {
  return (
    <li className="mb-1 h-[24px]">
      <div className="h-full flex flex-row justify-center items-end">
        <button
          type="button"
          className="text-grey-500 bg-grey-100 px-[8px] h-full flex items-center rounded-[4px] leading-[13px] text-[11px] lg:text-[13px]"
          onClick={onClick}
        >
          {date}
        </button>
      </div>
    </li>
  );
};

export default React.memo(DateItem);
