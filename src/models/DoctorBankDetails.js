import mongoose from "mongoose";

const { Schema } = mongoose;

const doctorBankDetailsSchema = new Schema(
  {
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: "Doctor",
      required: true,
      unique: true,
      index: true,
    },
    panNumber: { type: String, default: "" },
    accountHolderName: { type: String, default: "" },
    accountNumber: { type: String, default: "" },
    ifscCode: { type: String, default: "" },
    bankName: { type: String, default: "" },
    branchName: { type: String, default: "" },
    panCardUrl: { type: String, default: "" },
  },
  {
    timestamps: true,
    collection: "doctor_bank_details",
    minimize: false,
  }
);

export default mongoose.models.DoctorBankDetails ||
  mongoose.model("DoctorBankDetails", doctorBankDetailsSchema);
