import "./game";
import { boot } from "./game";
import { mount } from "../app";
import { Connect4 } from "../games/connect4";

mount(Connect4);
boot();
