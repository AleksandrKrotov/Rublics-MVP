import { z } from "zod";
import { profile } from "@/config/economy";

/** Входные данные setNickname (сырой текст до автофильтра). */
export const nicknameInput = z.string().max(profile.nickname.maxRawInputLength);
