import { userRoles } from "@dzfarm/contracts";
import { model, Schema } from "mongoose";
import { baseSchemaOptions, imageSubSchema } from "../../lib/mongoose.js";

const userSchema = new Schema(
  /** Universal join key with Firebase Auth (and the storefront's Sanity users) */
  {
    firebaseUid: { type: String, required: true, unique: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    displayName: { type: String, trim: true },
    phone: { type: String, trim: true },
    avatar: { type: imageSubSchema },
    role: { type: String, enum: userRoles, default: "user", index: true },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
  },
  baseSchemaOptions,
);

userSchema.index({ email: "text", displayName: "text" });
export const UserModel = model("User", userSchema);
export type UserDoc = InstanceType<typeof UserModel>;
