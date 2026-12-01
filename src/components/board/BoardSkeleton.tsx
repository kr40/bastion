/** Loading state for a board: same frame and proportions, so nothing shifts when it arrives. */
export function BoardSkeleton() {
  return (
    <div className="board-frame w-full p-[2.6%] pb-[1.4%]" aria-busy aria-label="Loading board">
      <div className="ml-[4.2%] aspect-square overflow-hidden">
        <div className="skeleton size-full !rounded-none opacity-60" />
      </div>
      <div className="h-[3.4cqw]" />
    </div>
  );
}
