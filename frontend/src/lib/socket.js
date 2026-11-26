import { io } from "socket.io-client";
import { API_URL, getAuthToken } from "@/lib/api";

let socket;
/** One shared Socket.io connection for the live agent feed. */
export function getSocket() {
  if (!socket) socket = io(API_URL, { auth: async (cb) => cb({ token: await getAuthToken() }), reconnectionDelayMax: 5000 });
  return socket;
}
