import {Component} from "react";

/**
 * Keeps a render failure inside one part of the page. Without a boundary React
 * unmounts the whole app, so one unreadable draft would leave a blank screen.
 * Give it a `key` that changes with its content so a new draft starts clean.
 */
export default class ErrorBoundary extends Component {
  state = {failed:false};
  static getDerivedStateFromError() { return {failed:true}; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
