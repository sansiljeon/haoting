import { createItemHandler } from "../_lib/record-route-handlers.js";
import { updateRecordById, deleteById } from "../_lib/google-sheets.js";

export default createItemHandler({
  store: { updateRecordById, deleteById },
  logTag: "api/study-records/:id",
});
