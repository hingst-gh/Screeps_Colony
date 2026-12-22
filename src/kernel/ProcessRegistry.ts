import type { KernelApi, Process } from "./Process";
import { ProcessRecord } from "./ProcessRecord";

export type ProcessConstructor = new (record: ProcessRecord, kernel: KernelApi) => Process;

// Maps the type name saved in Memory ("colony") to the class that runs it.
// This is what lets the kernel rebuild every process object after a global
// reset, when only the saved records are left.
export class ProcessRegistry {
  private readonly constructors = new Map<string, ProcessConstructor>();

  register(type: string, ctor: ProcessConstructor): void {
    this.constructors.set(type, ctor);
  }

  has(type: string): boolean {
    return this.constructors.has(type);
  }

  types(): string[] {
    return [...this.constructors.keys()];
  }

  create(record: ProcessRecord, kernel: KernelApi): Process {
    const ctor = this.constructors.get(record.type);
    if (!ctor) throw new Error(`No process class registered for type "${record.type}"`);
    return new ctor(record, kernel);
  }
}
