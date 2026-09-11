import { z } from "zod";
import {
  nameField,
  optionalCustomerNumberField,
  optionalEmailField,
  optionalNameField,
  optionalPhoneField,
} from "@/lib/field-validation";

export const createCustomerSchema = z.object({
  customerNumber: optionalCustomerNumberField(),
  name: nameField(),
  email: optionalEmailField(),
  phone: optionalPhoneField(),
  address: z.string().trim().max(300).optional(),
  company: optionalNameField(),
  taxId: z.string().trim().max(50).optional(),
  taxExempt: z.boolean().optional(),
  notes: z.string().max(5000).optional(),
});

export const updateCustomerSchema = createCustomerSchema.partial().extend({
  id: z.string(),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
