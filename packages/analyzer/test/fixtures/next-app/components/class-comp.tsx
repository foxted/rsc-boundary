"use client";

import { Component } from "react";

export class ClassComp extends Component<{ label: string }> {
  render() {
    return <span>{this.props.label}</span>;
  }
}
