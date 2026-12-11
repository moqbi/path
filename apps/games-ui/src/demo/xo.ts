import "./game";
import { boot } from "./game";
import { mount } from "../app";
import { XO } from "../games/xo";

mount(XO);
boot();
