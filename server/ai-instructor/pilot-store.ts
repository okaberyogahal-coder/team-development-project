import {InstructorStore} from './store';

const state = globalThis as typeof globalThis & {
  materialInstructor?: {store: InstructorStore; timer: ReturnType<typeof setInterval>};
};

export function getMaterialInstructorStore(): InstructorStore {
  if (!(state.materialInstructor?.store instanceof InstructorStore)) {
    if (state.materialInstructor) clearInterval(state.materialInstructor.timer);
    const store = new InstructorStore();
    state.materialInstructor = {store, timer: setInterval(() => store.sweep(Date.now()), 60_000).unref()};
  }
  return state.materialInstructor.store;
}

export function clearMaterialInstructorConversations(userId: string): void {
  if (state.materialInstructor?.store instanceof InstructorStore) {
    state.materialInstructor.store.clearConversations(userId);
  }
}
