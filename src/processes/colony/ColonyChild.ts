import { ColonyStore } from "../../colony/ColonyStore";
import { Process } from "../../kernel/Process";
import { RoomView } from "../../world/RoomView";

// Shared by every process that works for one colony. Gives each the same
// short ways to reach its room, the tick's view of it, and the colony's
// section of Memory.
export abstract class ColonyChild extends Process {
  protected get roomName(): string {
    return this.state.room as string;
  }

  // The room, or nothing when it cannot be seen or is no longer ours.
  protected get room(): Room | undefined {
    const room = Game.rooms[this.roomName];
    return room?.controller?.my ? room : undefined;
  }

  protected get view(): RoomView | undefined {
    const room = this.room;
    return room ? RoomView.of(room) : undefined;
  }

  protected get colony(): ColonyMemory {
    return ColonyStore.of(this.roomName);
  }

  protected get stage(): number {
    return this.colony.stage;
  }
}
